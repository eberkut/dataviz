"""Guard the boundary between validation, candidate storage and deployment."""

import hashlib
import json
import re
import shutil
import subprocess
import tomllib
from pathlib import Path

import pytest
import yaml


def workflows():
    for path in sorted(Path(".github/workflows").glob("*.yml")):
        yield path.stem, yaml.safe_load(path.read_text())


def test_publisher_is_the_only_write_boundary():
    for name, workflow in workflows():
        assert workflow["permissions"] == {}
        assert "pull_request_target" not in workflow["on"]
        for key, job in workflow["jobs"].items():
            grants = job["permissions"]
            if (name, key) == ("ci", "publish"):
                assert set(job["needs"]) == workflow["jobs"].keys() - {"publish"}
                assert "always()" not in job["if"]
                assert "vars.PAGES_ENABLED == 'true'" in job["if"]
                assert "github.ref == 'refs/heads/main'" in job["if"]
                assert job["uses"] == "./.github/workflows/pages.yml"
                assert grants == {"contents": "read", "pages": "write", "id-token": "write"}
            elif (name, key) == ("pages", "deploy"):
                assert "needs" not in job
                assert "github.ref == 'refs/heads/main'" in job["if"]
                assert "vars.PAGES_ENABLED == 'true'" in job["if"]
                assert job["environment"]["name"] == "github-pages"
                assert grants == {"pages": "write", "id-token": "write"}
                assert all("checkout" not in step.get("uses", "") for step in job["steps"])
            else:
                assert grants == {"contents": "read"}


def test_pinned_actions_and_upload_allowlist():
    diagnostics = {"web/test-results/**/*.png", "web/test-results/**/trace.zip"}
    allowed = {
        ("ci", "browsers"): diagnostics,
        ("ci", "lighthouse"): {"web/.lighthouseci/lhr-*.html"},
        ("verify-live", "smoke"): diagnostics,
        ("weather", "inventory"): {".local/weather/inventory.json"},
        ("weather", "smoke"): {".local/weather/groups/${{ matrix.code }}/"},
        ("weather", "national"): {".local/weather/groups/${{ matrix.code }}/"},
        ("weather", "validate-smoke"): {".local/weather/qualified/report.json"},
        ("weather", "collect"): {
            ".local/weather/qualified/report.json",
            ".local/candidate/weather/manifest.json",
            ".local/candidate/weather/*.gz",
        },
        ("refresh-materials", "candidate"): {
            ".local/candidate/materials/manifest.json",
            ".local/candidate/materials/materials.json",
        },
        ("refresh-ports", "candidate"): {
            ".local/candidate/ports/manifest.json",
            ".local/candidate/ports/ports.json",
        },
        ("refresh-prices", "candidate"): {
            ".local/candidate/prices/prices.json",
            ".local/candidate/prices/manifest.json",
        },
    }
    for name, workflow in workflows():
        for key, job in workflow["jobs"].items():
            steps = job.get("steps", [])
            for i, step in enumerate(steps):
                action = step.get("uses", "")
                if not action or action.startswith("./"):
                    continue
                assert re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", action)
                if action.startswith("actions/checkout@"):
                    assert step["with"]["persist-credentials"] is False
                if action.startswith("actions/upload-"):
                    if action.startswith("actions/upload-pages-artifact@"):
                        assert (name, key) == ("ci", "browsers")
                        assert step["with"] == {"path": "web/dist/", "retention-days": 1}
                        assert step["if"] == steps[i - 1]["if"]
                        check_scan(steps[i - 1], "web/dist/")
                    else:
                        paths = set(step["with"]["path"].splitlines())
                        expected = allowed[name, key]
                        assert paths
                        assert paths <= expected
                        allowed[name, key] = expected - paths
    assert not any(allowed.values())


def check_scan(step, path):
    assert step["uses"].startswith("dortort/betterleaks-action@")
    assert "continue-on-error" not in step
    assert step["with"] == {
        "version": "v2.0.3",
        "scan-mode": "filesystem",
        "scan-path": path,
        "report-format": "json",
        "report-path": "${{ runner.temp }}/betterleaks.json",
        "github-token": "",
        "redact": "true",
        "validate": "false",
        "analyze": "false",
        "fail-on-leak": "true",
    }


def test_ci_scans_clean_checkout_before_installing_dependencies():
    steps = dict(workflows())["ci"]["jobs"]["repository"]["steps"]
    assert steps[0]["uses"].startswith("actions/checkout@")
    assert "if" not in steps[1]
    check_scan(steps[1], ".")
    (hooks,) = (s for s in steps if "pre-commit run" in s.get("run", ""))
    assert hooks["env"]["SKIP"] == "secrets"


def test_ci_validation_jobs_run_independently():
    jobs = dict(workflows())["ci"]["jobs"]
    # Keep check names stable for the main branch ruleset.
    for key, name in {
        "repository": "Repository",
        "python": "Python",
        "frontend": "Frontend",
        "dependencies": "Dependencies",
        "lighthouse": "Lighthouse",
        "browsers": "Browsers (${{ matrix.profile }})",
    }.items():
        job = jobs[key]
        assert job["name"] == name
        assert "needs" not in job
        assert "continue-on-error" not in job
        if key in {"dependencies", "lighthouse"}:
            assert job["if"] == "github.event_name != 'push'"
        else:
            assert "if" not in job
    strategy = jobs["browsers"]["strategy"]
    assert strategy["fail-fast"] is False
    assert strategy["matrix"]["profile"] == (
        "${{ fromJSON(github.event_name == 'push' && "
        """'["production"]' || '["fixtures","production"]') }}"""
    )


def test_ci_documentation_scope():
    jobs = dict(workflows())["ci"]["jobs"]
    checkout, scope, setup, docs, full = jobs["python"]["steps"]
    assert checkout["with"]["fetch-depth"] == 2
    assert scope["if"] == "github.event_name == 'pull_request'"
    assert setup["with"]["web"] == "${{ steps.scope.outputs.docs != 'true' }}"
    assert docs["if"] == "steps.scope.outputs.docs == 'true'"
    assert docs["run"] == "uv run pytest tests/integration/test_documentation.py"
    assert full["if"] == "steps.scope.outputs.docs != 'true'"
    for key in ("frontend", "dependencies", "browsers", "lighthouse"):
        steps = jobs[key]["steps"]
        assert steps[:2] == [checkout, scope]
        assert steps[2]["if"] == full["if"]
        if key in {"frontend", "dependencies"}:
            assert all(step["if"] == full["if"] for step in steps[3:])


@pytest.mark.parametrize(
    ("paths", "docs_only"),
    [
        ([], False),  # No parent available for comparison.
        (["README.md"], True),
        (["docs/design.md", "docs/methodology/prices.md"], True),
        (["docs/example.py"], False),
        (["data/prices/README.md"], False),
        (["README.md", ".github/workflows/ci.yml"], False),
    ],
)
def test_ci_classifies_changed_paths(tmp_path, paths, docs_only):
    scope = dict(workflows())["ci"]["jobs"]["python"]["steps"][1]
    for path in paths:
        target = tmp_path / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.touch()
    output = tmp_path / "output"
    output.touch()
    bash = shutil.which("bash")
    git = shutil.which("git")
    assert bash
    assert git
    script = """
    git init -q
    git config user.name test
    git commit -qm base --allow-empty
    if (( $# )); then
      git add -- "$@"
      git commit -qm change
    fi
    """
    subprocess.run(  # noqa: S603 - Run the workflow guard in an isolated test repository.
        [bash, "-ec", script + scope["run"], "scope", *paths],
        cwd=tmp_path,
        env={
            "PATH": str(Path(git).parent),
            "HOME": str(tmp_path),
            "GIT_CONFIG_NOSYSTEM": "1",
            "EMAIL": "test@example.invalid",
            "GITHUB_OUTPUT": "output",
            "GITHUB_STEP_SUMMARY": "summary",
        },
        check=True,
    )
    assert output.read_text() == ("docs=true\n" if docs_only else "")


def test_ci_browser_profiles():
    steps = dict(workflows())["ci"]["jobs"]["browsers"]["steps"]
    builds = [step for step in steps if step.get("run") == "npm --prefix web run build"]
    assert len(builds) == 1
    assert builds[0]["if"] == "steps.scope.outputs.docs != 'true'"
    chromium, full = (step for step in steps if "run test:e2e" in step.get("run", ""))
    assert chromium["if"] == "github.event_name == 'push'"
    assert "--project=chromium" in chromium["run"]
    assert full["if"] == "github.event_name != 'push' && steps.scope.outputs.docs != 'true'"
    assert "--project" not in full["run"]
    assert all("run lighthouse" not in s.get("run", "") for s in steps)
    (upload,) = (s for s in steps if s.get("uses", "").startswith("actions/upload-artifact@"))
    assert "${{ matrix.profile }}" in upload["with"]["name"]


def test_lighthouse_measures_production_and_skips_documentation_only_changes():
    jobs = dict(workflows())["ci"]["jobs"]
    browsers = jobs["browsers"]["steps"]
    steps = jobs["lighthouse"]["steps"]
    (setup,) = (s for s in steps if s.get("uses") == "./.github/actions/setup")
    assert setup["if"] == "steps.scope.outputs.docs != 'true'"
    browser_commands = {s["run"] for s in browsers if "run" in s}
    (prepare,) = (cmd for cmd in browser_commands if "prepare --profile production" in cmd)
    build = "npm --prefix web run build"
    install = "web/node_modules/.bin/playwright install --with-deps chromium"
    assert {build, install} <= browser_commands
    guarded = [s["run"] for s in steps if "run" in s and s.get("if") == setup["if"]]
    assert guarded == [prepare, build, install, "npm --prefix web run lighthouse"]


def test_only_tested_production_build_can_be_uploaded_to_pages():
    jobs = dict(workflows())
    assert set(jobs["pages"]["jobs"]) == {"deploy", "verify"}
    steps = jobs["ci"]["jobs"]["browsers"]["steps"]
    (index,) = (i for i, s in enumerate(steps) if "upload-pages-artifact@" in s.get("uses", ""))
    verify = steps[index - 2]
    assert verify["if"] == "matrix.profile == 'production' && steps.scope.outputs.docs != 'true'"
    assert "check-site --require-commit" in verify["run"]
    assert 'jq -e --arg sha "$GITHUB_SHA"' in verify["run"]
    assert all(i < index - 2 for i, s in enumerate(steps) if "run test:e2e" in s.get("run", ""))
    assert steps[index]["if"] == (
        "matrix.profile == 'production' && github.repository == 'eberkut/dataviz' && "
        "github.ref == 'refs/heads/main' && vars.PAGES_ENABLED == 'true' && "
        "(github.event_name == 'push' || "
        "(github.event_name == 'workflow_dispatch' && inputs.publish))"
    )


def test_triggers_and_publication_queue():
    jobs = dict(workflows())
    assert set(jobs["ci"]["on"]) == {"push", "pull_request", "schedule", "workflow_dispatch"}
    assert jobs["ci"]["on"]["push"] == {"branches": ["main"]}
    assert jobs["ci"]["on"]["workflow_dispatch"]["inputs"]["publish"]["default"] is False
    assert set(jobs["pages"]["on"]) == {"workflow_call"}
    assert set(jobs["verify-live"]["on"]) == {"workflow_call", "schedule", "workflow_dispatch"}
    assert set(jobs["refresh-prices"]["on"]) == {"schedule", "workflow_dispatch"}
    assert jobs["pages"]["concurrency"] == {
        "group": "github-pages",
        "queue": "max",
        "cancel-in-progress": False,
    }
    publish = " ".join(jobs["ci"]["jobs"]["publish"]["if"].split())
    assert "github.repository == 'eberkut/dataviz'" in publish
    assert "!cancelled()" in publish
    for job in ("repository", "python", "frontend", "browsers"):
        assert f"needs.{job}.result == 'success'" in publish
    assert (
        "github.event_name == 'push' && needs.dependencies.result == 'skipped' && "
        "needs.lighthouse.result == 'skipped'" in publish
    )
    assert (
        "github.event_name == 'workflow_dispatch' && inputs.publish && "
        "needs.dependencies.result == 'success' && needs.lighthouse.result == 'success'" in publish
    )
    guard, deploy = jobs["pages"]["jobs"]["deploy"]["steps"]
    assert guard["id"] == "head"
    assert deploy["uses"].startswith("actions/deploy-pages@")
    assert jobs["pages"]["jobs"]["verify"]["needs"] == "deploy"


def test_port_refresh_is_a_manual_candidate_only():
    workflow = dict(workflows())["refresh-ports"]
    assert set(workflow["on"]) == {"workflow_dispatch"}
    assert workflow["on"]["workflow_dispatch"]["inputs"]["through"]["type"] == "number"
    (job,) = workflow["jobs"].values()
    assert "github.ref == 'refs/heads/main'" in job["if"]
    compare, upload = job["steps"][-2:]
    assert compare["env"]["THROUGH"] == "${{ inputs.through }}"
    assert "dataviz.pipelines.ports refresh" in compare["run"]
    assert '--through "$THROUGH"' in compare["run"]
    assert upload["if"] == "steps.compare.outputs.changed == 'true'"


def test_setup_pins_nested_actions():
    setup = yaml.safe_load(Path(".github/actions/setup/action.yml").read_text())
    for step in setup["runs"]["steps"]:
        if "uses" in step:
            assert re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", step["uses"])


def test_setup_uses_the_project_uv_pin():
    setup = yaml.safe_load(Path(".github/actions/setup/action.yml").read_text())
    (options,) = (
        step["with"]
        for step in setup["runs"]["steps"]
        if step.get("uses", "").startswith("astral-sh/setup-uv@")
    )
    assert "version" not in options
    assert options["version-file"] == "pyproject.toml"
    project = tomllib.loads(Path(options["version-file"]).read_text())
    assert re.fullmatch(r"==\d+\.\d+\.\d+", project["tool"]["uv"]["required-version"])
    assert re.fullmatch(r"[a-f0-9]{64}", options["checksum"])


def test_workflow_lint_is_strict_and_offline():
    steps = dict(workflows())["ci"]["jobs"]["repository"]["steps"]
    (lint,) = (step for step in steps if step.get("uses", "").startswith("jdx/arbitre@"))
    assert lint["with"] == {
        "profile": "default",
        "online": "false",
        "token": "",
        "strict-exit": "true",
    }


def test_dependency_updates_cover_the_manifests():
    config = yaml.safe_load(Path(".github/dependabot.yml").read_text())
    manifests = {
        "npm": "web/package-lock.json",
        "uv": "uv.lock",
        "github-actions": ".github/workflows/ci.yml",
        "pre-commit": ".pre-commit-config.yaml",
    }
    for update in config["updates"]:
        path = Path(manifests.pop(update["package-ecosystem"]))
        assert path.is_file()
        directory = "/web" if path.parent == Path("web") else "/"
        assert update["directory"] == directory
        assert update["schedule"]["interval"] == "weekly"
        assert update["cooldown"] == {"default-days": 7}
        (group,) = update["groups"].values()
        assert group == {"patterns": ["*"], "update-types": ["minor", "patch"]}
    assert not manifests


def test_node_types_follow_the_runtime_major():
    major = Path("web/.node-version").read_text().strip()
    assert major.isdecimal()
    packages = json.loads(Path("web/package-lock.json").read_text())["packages"]
    assert packages["node_modules/@types/node"]["version"].split(".")[0] == major

    updates = yaml.safe_load(Path(".github/dependabot.yml").read_text())["updates"]
    npm = next(item for item in updates if item["package-ecosystem"] == "npm")
    assert npm["ignore"] == [
        {"dependency-name": "@types/node", "update-types": ["version-update:semver-major"]}
    ]


REVISION = "a" * 40
EDITION = "2026-W51"
PAYLOAD = b"example"


def run_gate(tmp_path, gate, responses, *, transfer_failed=False):
    """Run only the two reviewed Bash guards, without network tools or inherited variables."""
    name, job = {"head": ("pages", "deploy"), "edition": ("verify-live", "smoke")}[gate]
    steps = dict(workflows())[name]["jobs"][job]["steps"]
    (step,) = (s for s in steps if s.get("id") == gate)
    assert step["shell"] == "bash"
    assert "if" not in step
    assert "continue-on-error" not in step
    tools = tmp_path / "bin"
    tools.mkdir()
    for command in ("jq", "cut", "sha256sum"):
        binary = shutil.which(command)
        assert binary, f"Missing {command}"
        (tools / command).symlink_to(binary)
    data = tmp_path / "data"
    (data / "prices").mkdir(parents=True)
    (data / "prices/prices.json").write_bytes(PAYLOAD)
    (data / "snapshots.json").write_text(json.dumps({"active": {"prices": {"edition": EDITION}}}))
    for index, response in enumerate(responses, 1):
        (tmp_path / f"response-{index}").write_text(response)
    stub = """
    attempt=1
    curl() {
      echo request >> calls
      printf '%s' "$(< response-$attempt)"
      return "$STATUS"
    }
    sleep() { :; }
    """
    bash = shutil.which("bash")
    assert bash
    result = subprocess.run(  # noqa: S603 - Fixed workflow guards with a stubbed PATH.
        [bash, "--noprofile", "--norc", "-eo", "pipefail", "-c", stub + step["run"]],
        cwd=tmp_path,
        env={
            "PATH": str(tools),
            "GITHUB_SHA": REVISION,
            "GITHUB_RUN_ID": "123",
            "RUNNER_TEMP": str(tmp_path),
            "GITHUB_STEP_SUMMARY": "summary",
            "STATUS": "1" if transfer_failed else "0",
        },
        capture_output=True,
        check=False,
        timeout=5,
    )
    assert (tmp_path / "calls").read_text().splitlines() == ["request"] * len(responses)
    return result.returncode == 0


@pytest.mark.parametrize(
    ("response", "transfer_failed", "allowed"),
    [
        (json.dumps({"sha": REVISION}), False, True),
        (json.dumps({"sha": REVISION}), True, False),
        (json.dumps({"sha": "b" * 40}), False, False),
        ("malformed", False, False),
        ("", False, False),
    ],
)
def test_deploy_requires_current_main(tmp_path, response, transfer_failed, allowed):
    assert run_gate(tmp_path, "head", [response], transfer_failed=transfer_failed) is allowed


def build_index(*, revision=REVISION, edition=EDITION, digest=None, profile="production"):
    prices = {"edition": edition, "sha256": digest or hashlib.sha256(PAYLOAD).hexdigest()}
    return json.dumps({"revision": revision, "datasets": {"prices": prices}, "profile": profile})


@pytest.mark.parametrize(
    ("response", "reason"),
    [
        (build_index(revision="b" * 40), "deployment mismatch"),
        (build_index(edition="2026-W50"), "deployment mismatch"),
        (build_index(digest="0" * 64), "deployment mismatch"),
        (build_index(profile="fixtures"), "deployment mismatch"),
        ("malformed", "invalid build index"),
        ("", "invalid build index"),
        ("{}\n" + build_index(), "invalid build index"),
        (build_index(revision=REVISION + "\n::error::unsafe"), "invalid build index"),
    ],
)
def test_unverified_site_exhausts_retries(tmp_path, response, reason):
    assert not run_gate(tmp_path, "edition", [response] * 8)
    summary = (tmp_path / "summary").read_text()
    assert summary.count(reason) == 8
    assert REVISION in summary
    assert EDITION in summary
    assert hashlib.sha256(PAYLOAD).hexdigest() in summary
    assert "unsafe" not in summary


def test_transfer_failure_discards_partial_response(tmp_path):
    assert not run_gate(tmp_path, "edition", [build_index()] * 8, transfer_failed=True)
    assert (tmp_path / "summary").read_text().count("transfer failed") == 8


def test_observed_revision_survives_later_failures(tmp_path):
    stale = build_index(revision="b" * 40, edition="2026-W50", digest="c" * 64)
    assert not run_gate(tmp_path, "edition", [stale] + ["invalid"] * 7)
    summary = (tmp_path / "summary").read_text()
    assert "b" * 40 in summary
    assert "2026-W50" in summary
    assert "c" * 64 in summary
    assert "Attempt 8 failed with invalid build index" in summary


def test_stale_then_current_site(tmp_path):
    assert run_gate(tmp_path, "edition", [build_index(revision="b" * 40), build_index()])
    summary = (tmp_path / "summary").read_text()
    assert "Attempt 1 failed with deployment mismatch" in summary
    assert "Attempt 2 matched production " + REVISION in summary
    assert EDITION in summary


def test_reproduction_is_manual_and_cannot_upload_trace_files():
    workflow = dict(workflows())["refresh-agents"]
    assert set(workflow["on"]) == {"workflow_dispatch"}
    active = json.loads(Path("data/snapshots.json").read_bytes())["active"]["waiting"]
    edition = workflow["on"]["workflow_dispatch"]["inputs"]["edition"]
    assert edition["options"] == [active["edition"]]
    job = workflow["jobs"]["reproduce"]
    assert "github.ref == 'refs/heads/main'" in job["if"]
    assert not any("upload" in step.get("uses", "") for step in job["steps"])
    assert "python -m dataviz waiting" in job["steps"][-1]["run"]
