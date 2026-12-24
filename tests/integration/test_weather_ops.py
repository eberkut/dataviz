"""Exercise the weather workflow gates and retry policy offline."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

WORKFLOW = Path(".github/workflows/weather.yml")


def test_weather_gates():
    weather = yaml.safe_load(WORKFLOW.read_text())
    assert set(weather["on"]) == {"workflow_dispatch", "schedule"}
    scope = weather["on"]["workflow_dispatch"]["inputs"]["scope"]
    assert scope["default"] == "inventory"
    assert scope["options"] == ["inventory", "smoke", "national"]
    monthly, annual = weather["on"]["schedule"]
    assert monthly["cron"] == "23 7 11 * *"
    assert annual["cron"] == "23 7 18 2 *"
    assert weather["env"]["SCOPE"] == (
        "${{ inputs.scope || github.event.schedule == '23 7 18 2 *' && 'national' || 'inventory' }}"
    )
    jobs = weather["jobs"]
    assert all(job["permissions"] == {"contents": "read"} for job in jobs.values())
    assert jobs["inventory"]["if"] == (
        "github.repository == 'eberkut/dataviz' && github.ref == 'refs/heads/main'"
    )
    smoke = jobs["smoke"]
    assert jobs["inventory"]["outputs"]["scope"] == "${{ env.SCOPE }}"
    assert smoke["if"] == (
        "needs.inventory.outputs.scope == 'smoke' || needs.inventory.outputs.scope == 'national'"
    )
    assert smoke["needs"] == "inventory"
    assert smoke["strategy"]["matrix"]["code"] == ["29", "75", "973"]
    assert jobs["validate-smoke"]["needs"] == ["inventory", "smoke"]
    assert any("weather-reference.ts" in s.get("run", "") for s in jobs["validate-smoke"]["steps"])
    national = jobs["national"]
    assert national["if"] == "needs.inventory.outputs.scope == 'national'"
    assert national["needs"] == ["inventory", "validate-smoke"]
    assert national["strategy"] == {
        "fail-fast": False,
        "max-parallel": 5,
        "matrix": {"code": "${{ fromJSON(needs.inventory.outputs.remaining) }}"},
    }
    assert national["steps"] == smoke["steps"]
    assert jobs["collect"]["needs"] == ["inventory", "national"]


def test_only_verified_national_candidates_reach_artifact_storage():
    jobs = yaml.safe_load(WORKFLOW.read_text())["jobs"]
    steps = jobs["collect"]["steps"]
    qualify, report, pack, upload = steps[-4:]
    assert all("if" not in step and "continue-on-error" not in step for step in steps[-4:])
    assert "weather.qualification" in qualify["run"]
    assert "--groups .local/weather/groups" in qualify["run"]
    assert "--metadata data/weather/positions.json" in qualify["run"]
    assert "--output .local/weather/qualified" in qualify["run"]
    assert report["with"]["path"] == ".local/weather/qualified/report.json"
    assert "weather.snapshot pack" in pack["run"]
    assert "--qualified .local/weather/qualified --output .local/candidate/weather" in pack["run"]
    assert "GITHUB_STEP_SUMMARY" in pack["run"]
    assert upload["with"]["if-no-files-found"] == "error"
    assert upload["with"]["retention-days"] == 7
    assert all(" promote " not in step.get("run", "") for step in steps)


def test_retry_preserves_inventory_and_completed_groups():
    jobs = yaml.safe_load(WORKFLOW.read_text())["jobs"]
    batch = "${{ github.run_id }}-${{ github.run_attempt }}"
    assert jobs["inventory"]["outputs"]["batch"] == batch
    prefix = "${{ needs.inventory.outputs.batch }}"
    for key, job in jobs.items():
        for step in job["steps"]:
            if "-artifact@" not in step.get("uses", ""):
                continue
            config = step["with"]
            assert "run-id" not in config
            if key == "inventory" or config.get("path") == ".local/weather/qualified/report.json":
                assert batch in config["name"]
            elif config.get("name", "").startswith("weather-candidate-"):
                assert key == "collect"
                assert config["name"] == "weather-candidate-" + batch
            elif "pattern" in config:
                suffix = "smoke-*" if key == "validate-smoke" else "*"
                assert config["pattern"] == f"group-{prefix}-{suffix}"
                assert config["merge-multiple"] is True
            elif "upload-artifact@" in step["uses"]:
                assert config["name"] == "group-" + prefix + "-${{ github.job }}-${{ matrix.code }}"
                assert config["overwrite"] is True
            else:
                assert config["name"] == "inventory-" + prefix


@pytest.mark.parametrize(
    ("codes", "expected"),
    [
        (["29", "75", "973", "01", "20", "984"], ["01", "20", "984"]),
        ([], []),
        (["01\n"], None),
        (["../"], None),
        (["01"] * 257, None),
    ],
)
def test_matrix_output(tmp_path, codes, expected):
    inventory = tmp_path / ".local/weather/inventory.json"
    inventory.parent.mkdir(parents=True)
    coverage = {
        "missingGroups": ["75"],
        "addedGroups": [],
        "missingYears": {"01": [], "93": [2010], "29": [2022]},
        "unexpectedMissingYears": {"29": [2022]},
    }
    inventory.write_text(json.dumps({"groups": codes, "resources": [], **coverage}))
    steps = yaml.safe_load(WORKFLOW.read_text())["jobs"]["inventory"]["steps"]
    (select,) = (s["run"] for s in steps if s.get("id") == "select")
    tools = tmp_path / "bin"
    tools.mkdir()
    jq = shutil.which("jq")
    bash = shutil.which("bash")
    assert jq
    assert bash
    (tools / "jq").symlink_to(jq)
    result = subprocess.run(  # noqa: S603 - Fixed offline script with the network step stubbed.
        [bash, "-e", "-c", "uv() { :; }\n" + select],
        cwd=tmp_path,
        env={"PATH": str(tools), "GITHUB_OUTPUT": "out", "GITHUB_STEP_SUMMARY": "summary"},
        check=False,
    )
    output = tmp_path / "out"
    if expected is None:
        assert result.returncode != 0
        assert not output.exists()
    else:
        assert result.returncode == 0
        summary = json.loads((tmp_path / "summary").read_text())
        assert summary["missingGroups"] == ["75"]
        assert summary["gaps"] == {"93": [2010], "29": [2022]}
        assert summary["unexpectedMissingYears"] == {"29": [2022]}
        assert (
            output.read_text() == "remaining=" + json.dumps(expected, separators=(",", ":")) + "\n"
        )
