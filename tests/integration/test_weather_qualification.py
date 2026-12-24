"""Join verified observation grids to pinned station histories offline."""

import gzip
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pytest

from dataviz import storage
from dataviz.pipelines.weather import observations as obs
from dataviz.pipelines.weather import qualification as q
from dataviz.pipelines.weather.contract import Site, read_grid


def position(start, end, altitude):
    return {
        "dateDebut": start,
        "dateFin": end,
        "latitude": 48.5,
        "longitude": -4.4,
        "altitude": altitude,
    }


def history(folder, name, rows, monkeypatch):
    raw = storage.pretty(rows)
    (folder / name).write_bytes(raw)
    monkeypatch.setitem(q.METADATA, name, storage.digest(raw))


def test_history_binding(tmp_path, monkeypatch):
    ids = ["29075001"]
    with pytest.raises(ValueError, match="unsafe"):
        q._histories(tmp_path, ids)
    row = {"id": ids[0], "nom": "Brest", "positions": [position("2006-01-01", "", 94)]}
    for path in q.METADATA:
        history(tmp_path, path, [row], monkeypatch)
    with pytest.raises(ValueError, match="Ambiguous"):
        q._histories(tmp_path, ids)
    (tmp_path / "fiches.json").write_text("[]")
    with pytest.raises(ValueError, match="history changed"):
        q._histories(tmp_path, ids)


def install_histories(tmp_path, monkeypatch):
    positions = [
        position("2006-01-01", "2006-01-03", 15),
        position("2006-01-05", "", 42),
        position("2011-02-01", "2011-02-01", 16),
    ]
    brest = [position("1945-01-01", "2016-12-13", 94), position("2016-12-14", "", 92)]
    history(
        tmp_path,
        "fiches.json",
        [
            {"id": "29075001", "nom": "Brest", "positions": brest},
            {"id": "75114001", "nom": "Paris", "positions": positions},
        ],
        monkeypatch,
    )
    history(
        tmp_path,
        "fiches_type5.json",
        [
            {"id": "97301001", "nom": "Guyane", "positions": [position("2000-01-01", "", 4)]},
        ],
        monkeypatch,
    )


def test_dated_locations_and_clock_holds(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    output = Path(".local/weather/test")
    install_histories(tmp_path, monkeypatch)

    grid = np.ones(obs.SLOTS, dtype=np.uint8)
    grid[obs.DAYTIME[6, 0]] = 0
    grid[obs.DAYTIME[7, 0]] = 3
    raw = gzip.compress(grid.tobytes())

    def group(code, key) -> dict:
        (tmp_path / f"{code}-{key}.bin").write_bytes(raw)
        return {
            "basis": "FU" if code == "973" else "UTC",
            "code": code,
            "inventory": "a" * 64,
            "sources": [{"retrieved": "2026-01-01T22:30:00-03:00"}],
            "stations": [
                {
                    "id": key,
                    "locations": [["Source", 48.5, -4.4, 42, 0, obs.SLOTS - 1]],
                    "sha256": storage.digest(raw),
                    "bytes": len(raw),
                }
            ],
        }

    groups = [group("29", "29075001"), group("75", "75114001"), group("973", "97301001")]
    groups[0]["stations"].append({"id": "29075002", "locations": [["Undated"]]})
    verified = {"groups": groups, "snapshotBytes": 1234, "rollover": {"addedBytes": 45}}
    monkeypatch.setattr(q.report, "collect", lambda *_, **__: verified)
    q.qualify(Path("inventory"), tmp_path, tmp_path, output)
    summary = json.loads((output / "qualification.json").read_bytes())
    assert summary["retrieved"] == "2026-01-02"
    assert summary["scope"] == "smoke"
    assert summary["excluded"] == {
        "29075001": "no comparable period",
        "29075002": "missing metadata",
        "97301001": "FU unverified",
    }
    assert summary["stationCount"] == 4
    (site,) = summary["sites"]
    assert site["id"] == "75114001-20060105"
    assert summary["daytimeBytes"] == site["bytes"]
    grid = read_grid(output, Site.model_validate_json(json.dumps(site)))
    days = np.frombuffer(grid, dtype=np.uint8).reshape(obs.DAYTIME.shape)
    assert not days[:4].any()
    assert days[4].all()
    assert days[6, 0] == 0
    assert days[6, 1:].all()
    assert days[7, 0] == 3
    assert not days[obs.DATES.index(date(2011, 2, 1))].any()

    def evidence(code):
        data = (output / "evidence" / f"{code}.json").read_bytes()
        assert storage.digest(data) == summary["groups"][code]["evidenceSha256"]
        return json.loads(data)[0]

    assert [s["januaryDays"] for s in evidence("29")["periods"]] == [77, 63]
    assert "completeDays" not in evidence("973")["periods"][0]
    paris = evidence("75")
    assert paris["gapDays"] == paris["overlapDays"] == 1
    assert paris["periods"][1]["completeDays"] == obs.DAYS - 6
    assert paris["periods"][1]["strictDays"] == obs.DAYS - 7
    assert paris["periods"][1]["observationPositions"][0]["completeDays"] == obs.DAYS - 6
    assert paris["periods"][2]["observationPositions"] == []
    check_portable_history(output, verified, site["file"], monkeypatch)
    with pytest.raises(ValueError, match="fresh"):
        q.qualify(Path("inventory"), tmp_path, tmp_path, output)
    groups.pop()
    with pytest.raises(ValueError, match="Unreviewed"):
        q.qualify(Path("inventory"), tmp_path, tmp_path, output.with_name("partial"))
    with pytest.raises(ValueError, match="disagree"):
        q._screen(groups[0], groups[1]["stations"][0], {}, tmp_path, output)


def check_portable_history(output, verified, file, monkeypatch):
    tmp_path = Path.cwd()
    portable = output / "positions.json"
    frozen = portable.read_bytes()
    monkeypatch.setattr(q, "POSITIONS_SHA256", storage.digest(frozen))
    replay = output.with_name("replay")
    q.qualify(Path("inventory"), tmp_path, portable, replay)
    assert json.loads((replay / "report.json").read_bytes()) == verified
    assert (replay / "qualification.json").read_bytes() == (
        output / "qualification.json"
    ).read_bytes()
    assert (replay / file).read_bytes() == (output / file).read_bytes()
    with pytest.raises(ValueError, match="roster changed"):
        q._reviewed(portable, ["29075001"], {"29"})
    portable.write_bytes(frozen + b" ")
    with pytest.raises(ValueError, match="Unreviewed station"):
        q._reviewed(portable, ["29075001"], {"29"})


def test_command_rejects_destinations_outside_workspace(tmp_path):
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "dataviz.pipelines.weather.qualification",
            "--inventory",
            "inventory.json",
            "--groups",
            "groups",
            "--metadata",
            "history",
            "--output",
            "web/dist",
        ],
        cwd=tmp_path,
        check=False,
        capture_output=True,
    )
    assert result.returncode != 0
    assert b"Write weather evidence below" in result.stderr


def test_pinned_national_roster():
    metadata = Path("data/weather/positions.json").resolve()
    selected = json.loads(storage.read(metadata))
    histories = q._reviewed(metadata, list(selected), set(q.source.BASELINE))
    assert len(selected) == 2686
    assert len(histories) == 2682
    assert len(histories["29075001"][1]) == 2
    assert histories["17300009"][1][0].start == obs.START
    assert histories["17300009"][1][0].end == obs.DATES[-1]
