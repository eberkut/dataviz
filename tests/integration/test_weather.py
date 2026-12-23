"""Offline smoke matrix, inventory transfer and collector boundaries."""

import gzip
import json
import subprocess
import sys
from pathlib import Path
from threading import Event

import httpx2
import pytest
from typer.testing import CliRunner

from dataviz import storage
from dataviz.pipelines.weather import __main__ as cli
from dataviz.pipelines.weather import batch, report, source
from dataviz.pipelines.weather import observations as obs

STATIONS = {"29": "29075001", "75": "75114001", "973": "97301001"}


def payload(code):
    rows = [obs.HEADER]
    readings = ["0;1", "1;0", "0;9", "0.1;9", "NaN;1", "1;2", "-1;1", ";", "0.1;1"]
    for i, reading in enumerate(readings):
        rows.append(f"{STATIONS[code]};A;1;2;3;2006010100{i * 6:02d};{reading}".encode())
    return gzip.compress(b"\n".join(rows) + b"\n")


def resource(code):
    return {
        "id": code,
        "title": "data",
        "url": source.PREFIX + f"MN_{code}_2006-2025.csv.gz",
        "format": "csv.gz",
        "checksum": None,
        "filesize": len(payload(code)),
        "last_modified": "2026-01-01",
        "extras": {},
    }


def catalogue() -> dict:
    return {
        "id": source.DATASET,
        "license": "lov2",
        "organization": {"name": "Météo-France"},
        "resources": [*map(resource, source.SMOKE), {"title": "documentation", "format": "pdf"}],
    }


def test_discovery(monkeypatch):
    raw = storage.pretty(catalogue())
    with pytest.raises(ValueError, match="Missing"):
        source.parse(raw, "national")
    monkeypatch.setattr(source, "BASELINE", set(source.SMOKE))
    dup = catalogue()
    dup["resources"][1]["id"] = "29"
    with pytest.raises(ValueError, match="Duplicate"):
        source.parse(storage.pretty(dup), "smoke")
    result = source.parse(raw, "national")
    assert result["groups"] == ["29", "75", "973"]
    assert result["excluded"] == ["documentation"]
    assert result["missingYears"]["75"] == []
    with pytest.raises(ValueError, match="dataset"):
        source.parse(b'{"id":"other"}', "smoke")
    for resources in [
        [],
        [resource("29")] * 2,
        [resource("29") | {"url": "https://other.invalid"}],
    ]:
        with pytest.raises(ValueError, match=r"Missing|overlapping|Unexpected"):
            source.parse(storage.pretty(catalogue() | {"resources": resources}), "smoke")


@pytest.fixture
def smoke(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    root = Path(".local/weather")
    inventory = root / "inventory.json"
    groups = root / "groups"

    def respond(request):
        if request.url == source.CATALOGUE:
            return httpx2.Response(200, json=catalogue())
        return httpx2.Response(200, content=payload(request.url.path.split("_")[-2]))

    with source.client():
        pass
    monkeypatch.setattr(
        source, "client", lambda: httpx2.Client(transport=httpx2.MockTransport(respond))
    )
    cli.inventory("smoke", inventory)
    for code in source.SMOKE:
        cli.group(inventory, code, groups)
    monkeypatch.setattr(batch, "REFERENCES", {"29075001": [0] * 4, "75114001": [0] * 4})
    return inventory, groups


def test_end_to_end(smoke):
    inventory, groups = smoke
    output = inventory.with_name("report.json")
    cli.collect(inventory, groups, output, smoke_only=True)
    result = json.loads(output.read_text())
    assert result["stationCount"] == 3
    assert result["strictReference"] == batch.REFERENCES
    assert result["referenceStatusCounts"]["29075001"] == [12600, 0, 0, 0, 0]
    assert result["common"] == batch.REFERENCES
    station = result["groups"][0]["stations"][0]
    assert station["known"] == 5
    assert station["provisional"] == 2
    assert station["completeDays"] == 0
    values = batch.decode(groups / "29-29075001.bin", station)
    assert values[:9].tolist() == [1, 2, 3, 4, 0, 0, 0, 0, 2]
    assert report.collect(inventory, groups, smoke_only=False) == result
    with pytest.raises(ValueError, match="below"):
        cli.destination(Path("web/dist/file"))
    with pytest.raises(ValueError, match="Unknown"):
        cli.group(inventory, "../../", groups)


def test_group_integrity(smoke, monkeypatch):
    inventory, groups = smoke

    def verify(reason):
        with pytest.raises(ValueError, match=reason):
            report.collect(inventory, groups, smoke_only=False)

    monkeypatch.setitem(batch.REFERENCES, "75114001", [1] * 4)
    verify("Reference")
    (groups / "extra.bin").touch()
    verify("Unexpected station files")
    file = groups / "75.json"
    group = json.loads(file.read_text())
    station = group["stations"][0]
    for reason, changes in [
        ("Invalid group", {"inventory": "stale"}),
        ("Empty group", {"stations": []}),
        ("duplicate", {"stations": [station, station]}),
        ("coverage", {"stations": [station | {"known": 0}]}),
        ("digest", {"stations": [station | {"bytes": 0}]}),
    ]:
        file.write_text(json.dumps(group | changes))
        verify(reason)
    (groups / "75-75114001.bin").rename(groups / "75-29075001.bin")
    file.write_text(json.dumps(group | {"stations": [station | {"id": "29075001"}]}))
    verify("several groups")
    file.unlink()
    verify("Group set")


def test_grid_corruption(tmp_path):
    path = tmp_path / "test.bin"
    for data in [b"short", bytes([5]) * obs.SLOTS]:
        raw = gzip.compress(data)
        path.write_bytes(raw)
        with pytest.raises(ValueError, match="grid"):
            batch.decode(path, {"sha256": storage.digest(raw), "bytes": len(raw)})


def test_source_integrity(smoke):
    inventory, groups = smoke
    data = json.loads(inventory.read_text())
    record = data["resources"][0]
    for change, reason in [
        ({"size": 0}, "Resource changed"),
        ({"url": "bad"}, "Invalid inventory"),
    ]:
        data["resources"] = [record | change]
        inventory.write_text(json.dumps(data))
        with pytest.raises(ValueError, match=reason):
            cli.group(inventory, "29", groups)
    data["resources"] = []
    inventory.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="No station"):
        cli.group(inventory, "29", groups)


def test_cli():
    result = subprocess.run(
        [sys.executable, "-m", "dataviz.pipelines.weather", "--help"],
        capture_output=True,
        check=True,
    )
    assert b"inventory" in result.stdout
    assert (
        CliRunner().invoke(cli.app, ["inventory", "--scope", "bad", "--output", "f"]).exit_code == 2
    )


def test_grid_contract():
    properties = json.loads(Path("schemas/weather.json").read_text())["properties"]
    assert properties["version"]["const"] == batch.VERSION
    assert properties["grid"]["const"] == batch.GRID


def test_missing_group_and_decade(monkeypatch):
    monkeypatch.setattr(source, "BASELINE", frozenset((*source.SMOKE, "93")))
    data = catalogue()
    raw = storage.pretty(data)
    assert source.parse(raw, "inventory")["missingGroups"] == ["93"]
    with pytest.raises(ValueError, match="93"):
        source.parse(raw, "national")

    def decade(code, period):
        return resource("29") | {
            "id": code + period,
            "url": source.PREFIX + f"MN_{code}_{period}.csv.gz",
        }

    # The known gap in Seine-Saint-Denis must remain visible and cannot excuse another group.
    data["resources"].extend([decade("93", "2006-2009"), decade("93", "2020-2025")])
    reviewed = source.parse(storage.pretty(data), "national")
    assert reviewed["missingYears"]["93"] == list(range(2010, 2020))
    assert reviewed["unexpectedMissingYears"] == {}
    data["resources"][0] = decade("29", "2006-2009")
    data["resources"].append(decade("29", "2020-2025"))
    raw = storage.pretty(data)
    assert source.parse(raw, "inventory")["unexpectedMissingYears"] == {
        "29": list(range(2010, 2020))
    }
    with pytest.raises(ValueError, match="29"):
        source.parse(raw, "national")
    with pytest.raises(ValueError, match="29"):
        source.parse(raw, "smoke")
    data["resources"].pop(1)
    assert "75" in source.parse(storage.pretty(data), "inventory")["missingGroups"]


def test_scratch_sampler_keeps_transient_spill(tmp_path, monkeypatch):
    stop = Event()
    folder = tmp_path / "duckdb.tmp"
    folder.mkdir()
    spill = folder / "spill"
    spill.write_bytes(b"busy")
    (tmp_path / "input").write_bytes(b"raw")

    def next_sample(timeout):
        assert timeout == 0.25
        if spill.exists():
            spill.unlink()
            return False
        return True

    monkeypatch.setattr(stop, "wait", next_sample)
    assert batch._scratch_peak(tmp_path, stop) == 7
