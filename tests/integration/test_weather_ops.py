"""Offline checks for the weather workflow and independent reference series."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

from dataviz.pipelines.weather import alignment

WORKFLOW = Path(".github/workflows/weather.yml")


def test_weather_gates():
    weather = yaml.safe_load(WORKFLOW.read_text())
    assert set(weather["on"]) == {"workflow_dispatch", "schedule"}
    scope = weather["on"]["workflow_dispatch"]["inputs"]["scope"]
    assert scope["default"] == "inventory"
    assert scope["options"] == ["inventory", "smoke", "national"]
    assert weather["env"]["SCOPE"] == "${{ inputs.scope || 'inventory' }}"
    jobs = weather["jobs"]
    assert all(job["permissions"] == {"contents": "read"} for job in jobs.values())
    assert jobs["inventory"]["if"] == (
        "github.repository == 'eberkut/dataviz' && github.ref == 'refs/heads/main'"
    )
    smoke = jobs["smoke"]
    assert smoke["if"] == "inputs.scope == 'smoke' || inputs.scope == 'national'"
    assert smoke["needs"] == "inventory"
    assert smoke["strategy"]["matrix"]["code"] == ["29", "75", "973"]
    assert jobs["validate-smoke"]["needs"] == ["inventory", "smoke"]
    assert any("weather-reference.ts" in s.get("run", "") for s in jobs["validate-smoke"]["steps"])
    national = jobs["national"]
    assert national["if"] == "inputs.scope == 'national'"
    assert national["needs"] == ["inventory", "validate-smoke"]
    assert national["strategy"] == {
        "fail-fast": False,
        "max-parallel": 5,
        "matrix": {"code": "${{ fromJSON(needs.inventory.outputs.remaining) }}"},
    }
    assert national["steps"] == smoke["steps"]
    assert jobs["collect"]["needs"] == ["inventory", "national"]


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
            if key == "inventory" or config.get("path") == ".local/weather/report.json":
                assert batch in config["name"]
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


def test_wet_hour_requires_complete_matching_support(tmp_path):
    hours = tmp_path / "hours.csv"
    hours.write_text("NUM_POSTE;AAAAMMJJHH;RR1;QRR1\n01234567;2024010101;0.2;1\n")
    minutes = tmp_path / "minutes.csv"
    rows = ["NUM_POSTE;AAAAMMJJHHMN;RR;QRR"]
    rows.extend(f"01234567;2024010100{m:02d};0;1" for m in range(0, 60, 6))
    rows.append("01234567;202401010100;0.2;9")
    minutes.write_text("\n".join(rows))
    assert alignment.rainfall(hours, minutes, ["01234567"]) == [("01234567", 1, 1, 0, 0, 0)]
    rows[3] = rows[4]
    minutes.write_text("\n".join(rows))
    assert alignment.rainfall(hours, minutes, ["01234567"]) == []


def test_offset_crosses_midnight(tmp_path):
    hours = tmp_path / "hours.csv"
    hours.write_text(
        "NUM_POSTE;LAT;LON;AAAAMMJJHH;T;QT\n"
        "97307001;4.8;-52.3;2024010121;25.0;1\n"
        "97307001;4.8;-52.3;2024010200;24.5;1\n"
    )
    synop = tmp_path / "synop.csv"
    synop.write_text(
        "lat;lon;geo_id_wmo;validity_time;t\n4.8;-52.3;81405;2024-01-02T00:00:00Z;298.15\n"
    )
    assert alignment.offsets(hours, synop) == [
        ("97307001", "81405", 1, -3, 1, 1),
        ("97307001", "81405", 1, 0, 1, 0),
    ]


def test_pacific_offsets_use_synop_reports_and_tenths(tmp_path):
    hours = tmp_path / "hours.csv"
    hours.write_text(
        "NUM_POSTE;AAAAMMJJHH;T;QT\n98715002;2024063014;28.5;1\n98715003;2024063015;28.5;1\n"
    )
    archive = tmp_path / "archive.csv"
    archive.write_text(
        "DATE,TMP,REPORT_TYPE\n"
        '2024-07-01T00:00:00,"+0285,1",FM-12\n'
        '2024-07-01T00:00:00,"+0290,1",FM-15\n'
        '2024-07-01T00:00:00,"+9999,1",FM-12\n'
    )
    assert alignment.pacific_offsets(hours, "98715002", archive) == [(7, -600, 1, 1)]
