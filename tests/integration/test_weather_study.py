"""Reproduce the Brittany observation contract without any network requests."""

import gzip
import json
from datetime import date
from pathlib import Path

import numpy as np
import pytest

from dataviz import storage
from dataviz.pipelines.weather import __main__ as cli
from dataviz.pipelines.weather import batch, study
from dataviz.pipelines.weather import observations as obs


def test_study_contract():
    cli.check_study()
    manifest = study.manifest(study.STUDY)
    schema = json.loads(Path("schemas/weather-study.json").read_bytes())
    assert schema == study.Manifest.model_json_schema()
    grids = {s.id: study.read_days(study.STUDY, s)[obs.JANUARY] for s in manifest.sites}
    lanveoc = grids["29120001"]
    assert np.count_nonzero(lanveoc >= 3) == 12_580
    assert not (lanveoc < 3).all(axis=1).any()
    assert lanveoc.all()
    # Independent reference, direct slicing rather than prefix sums.
    dry = (lanveoc == 1) | (lanveoc == 3)
    starts = np.stack([dry[:, i : i + 30].all(axis=1) for i in range(61)], axis=1)
    assert starts[:, 10].sum() == 90
    assert starts[:, 10:21].any(axis=1).sum() == 97
    assert starts[:, :21].any(axis=1).sum() == 103
    assert starts.any(axis=1).sum() == 121
    fixed = starts.sum(axis=0)
    assert fixed.max() == 95
    assert fixed.argmax() == 34
    assert (starts[:, 34] & ~starts[:, 10]).sum() == 20
    assert (starts[:, 10] & ~starts[:, 34]).sum() == 15
    assert starts[7 * (2023 - 2006) + 6].nonzero()[0].tolist() == [21]
    complete = {key: grid.all(axis=1) for key, grid in grids.items()}
    assert {key: days.sum() for key, days in complete.items()} == {
        "29120001": 140,
        "29168001": 102,
        "29163003": 132,
        "22016001": 119,
        "29075001-2006": 77,
        "29075001-2016": 63,
    }
    assert not (complete["29075001-2006"] & complete["29075001-2016"]).any()
    assert (complete["29163003"] & complete["22016001"]).sum() == 111


@pytest.fixture
def frozen():
    raw = json.loads((study.STUDY / "manifest.json").read_bytes())
    raw["sites"] = raw["sites"][-2:]
    del raw["sources"]["observations"]["22"]
    return raw


def test_manifest_rejects_mismatches(tmp_path, frozen):
    def invalid(message):
        storage.replace(tmp_path / "manifest.json", storage.pretty(frozen))
        with pytest.raises(ValueError, match=message):
            study.manifest(tmp_path)

    site = frozen["sites"][0]
    site["end"] = "2016-12-14"
    invalid("Conflicting periods")
    site["file"] = "../invalid.bin"
    invalid("Invalid site")
    frozen["grid"]["stamp"] = "start"
    invalid("Unexpected grid")


def test_study_payload_must_stay_below_150_kb(tmp_path, frozen):
    site = frozen["sites"][0]
    site["bytes"] = 149_999
    storage.replace(tmp_path / "manifest.json", storage.pretty(frozen))
    assert study.manifest(tmp_path).sites[0].size == 149_999
    site["bytes"] = 150_000
    storage.replace(tmp_path / "manifest.json", storage.pretty(frozen))
    with pytest.raises(ValueError, match="less than 150000"):
        study.manifest(tmp_path)


def test_binary_guards(tmp_path):
    site = study.manifest(study.STUDY).sites[-1]
    path = tmp_path / site.file
    path.write_bytes(b"")
    with pytest.raises(ValueError, match="digest"):
        study.read_days(tmp_path, site)
    for data, message in [
        (b"\x00" * (obs.DAYTIME.size + 1), "grid"),
        (b"\x05" * obs.DAYTIME.size, "grid"),
        (b"\x01" * obs.DAYTIME.size, "outside"),
    ]:
        payload = gzip.compress(data)
        path.write_bytes(payload)
        changed = site.model_copy(update={"size": len(payload), "sha256": storage.digest(payload)})
        with pytest.raises(ValueError, match=message):
            study.read_days(tmp_path, changed)


def _utc_grid():
    grid = np.zeros(obs.SLOTS, dtype=np.uint8)
    for day, hour in [
        ("2006-01-01", 8),
        ("2016-03-26", 8),
        ("2016-03-27", 7),
        ("2016-10-29", 7),
        ("2016-10-30", 8),
        ("2016-12-14", 8),
        ("2024-02-29", 8),
        ("2025-12-31", 8),
    ]:
        slot = (date.fromisoformat(day) - obs.START).days * 240 + hour * 10
        grid[slot : slot + 91] = 1
        grid[slot] = 4
        grid[slot + 90] = 2
    return grid


def _station_receipt(report, group, source, metadata, out):
    group["stations"] = []
    report.write_bytes(storage.pretty(group))
    with pytest.raises(ValueError, match="Station receipt"):
        cli.replay_study(report.parent, metadata, out)
    station = {"id": "29075001", "sha256": storage.digest(source), "bytes": len(source)}
    group["stations"] = [station, station]
    report.write_bytes(storage.pretty(group))
    with pytest.raises(ValueError, match="Duplicate station"):
        study._stations(report.parent, study.manifest(study.STUDY))
    group["stations"] = [station]
    report.write_bytes(storage.pretty(group))


def test_replay(tmp_path, monkeypatch, frozen):
    monkeypatch.chdir(tmp_path)
    root = study.STUDY
    metadata = Path("fiches.json")
    groups = Path("groups")
    groups.mkdir()
    out = Path(".local/weather/replay")
    inputs = frozen["sources"]
    rows = [
        {
            "id": "29075001",
            "positions": [
                {
                    "latitude": s["latitude"],
                    "longitude": s["longitude"],
                    "altitude": s["altitude"],
                    "dateDebut": s["start"],
                    "dateFin": s["end"],
                }
                for s in frozen["sites"]
            ],
        }
    ]
    rows[0]["positions"].append({"dateDebut": "1980-01-01", "dateFin": "2005-12-31"})
    metadata.write_bytes(storage.pretty(rows))
    lock = root / "manifest.json"
    storage.replace(lock, storage.pretty(frozen))
    with pytest.raises(ValueError, match="history digest"):
        cli.replay_study(groups, metadata, out)
    inputs["metadata"]["sha256"] = storage.digest(metadata.read_bytes())
    storage.replace(lock, storage.pretty(frozen))
    # A clock error in the archive would shift every selected start.
    report = groups / "29.json"
    report.write_bytes(storage.pretty({"basis": "FU"}))
    with pytest.raises(ValueError, match="UTC"):
        cli.replay_study(groups, metadata, out)
    group = {"basis": "UTC", "grid": batch.GRID, "code": "29", "sources": []}
    report.write_bytes(storage.pretty(group))
    with pytest.raises(ValueError, match="sources"):
        cli.replay_study(groups, metadata, out)
    group["sources"] = inputs["observations"]["29"]
    grid = _utc_grid()
    source = gzip.compress(grid.tobytes())
    (groups / "29-29075001.bin").write_bytes(source)
    _station_receipt(report, group, source, metadata, out)
    for site in frozen["sites"]:
        site["sourceSha256"] = storage.digest(source)
    storage.replace(lock, storage.pretty(frozen))
    with pytest.raises(ValueError, match="Rebuilt station"):
        cli.replay_study(groups, metadata, out)
    for s, site in zip(frozen["sites"], study.manifest(root).sites, strict=True):
        expected = np.zeros(obs.DAYTIME.shape, dtype=np.uint8)
        expected[site.span] = grid[obs.DAYTIME[site.span]]
        packed = gzip.compress(expected.tobytes(), compresslevel=6, mtime=0)
        s["bytes"] = len(packed)
        s["sha256"] = storage.digest(packed)
        s["file"] = s["id"] + "." + s["sha256"] + ".bin"
    storage.replace(lock, storage.pretty(frozen))
    cli.replay_study(groups, metadata, out)
    for site, n in zip(study.manifest(out).sites, [5, 3], strict=True):
        days = study.read_days(out, site)
        assert days.all(axis=1).sum() == n
        assert np.count_nonzero(days[:, -1] == 2) == n
        assert not (days == 4).any()
    frozen["sites"][1]["altitude"] += 1
    storage.replace(lock, storage.pretty(frozen))
    with pytest.raises(ValueError, match="positions"):
        cli.replay_study(groups, metadata, out)
