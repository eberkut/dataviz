"""Pack, verify and promote a local edition without downloading any observations."""

import base64
import gzip
import json
import subprocess
import sys
from pathlib import Path
from shutil import copytree

import pytest
from typer.testing import CliRunner

from dataviz import storage
from dataviz.pipelines.weather import snapshot as weather

ROOT = Path(".local/weather/batch")
INPUT = ROOT / "qualified"
OUTPUT = Path(".local/candidate/weather")
INDEX = INPUT / "qualification.json"
SOURCE = "f" * 64
STATION = "17300009"


def _write(path, data):
    raw = storage.pretty(data)
    storage.replace(path, raw)
    return storage.digest(raw)


@pytest.fixture
def batch(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(weather, "BASELINE", {"17", "975"})
    _write(storage.INDEX, {"schemaVersion": 1, "active": {"prices": {"edition": "test"}}})
    resources = [{"code": code, "id": code.rjust(36, "a")} for code in sorted(weather.BASELINE)]
    inventory = _write(ROOT / "inventory.json", {"resources": resources})
    raw = b"\x03" * (7305 * 90)
    payload = gzip.compress(raw, compresslevel=6, mtime=0)
    digest = storage.digest(payload)
    file = f"{STATION}.{digest}.bin"
    storage.replace(INPUT / file, payload)
    period = {
        "id": STATION,
        "start": "2006-01-01",
        "end": "2025-12-31",
        "latitude": 46.1,
        "longitude": -1.1,
        "altitude": 8,
    }
    location = {
        "latitude": 46.2,
        "longitude": -1.1,
        "altitude": 8,
        "distanceMetres": 11000,
        "completeDays": 7305,
    }
    omitted = "97501001"
    site = {
        **period,
        "station": STATION,
        "name": "Aéroport",
        "file": file,
        "bytes": len(payload),
        "sha256": digest,
        "sourceSha256": SOURCE,
    }
    rows = {
        "17": {
            "station": STATION,
            "name": site["name"],
            "exclusion": None,
            "periods": [{}, {**period, "observationPositions": [location]}],
        },
        "975": {
            "station": omitted,
            "name": "Autre site",
            "exclusion": "FU unverified",
            "periods": [],
        },
    }
    groups = {}
    for code, row in rows.items():
        evidence = _write(INPUT / "evidence" / f"{code}.json", [row])
        groups[code] = {"stations": 1, "eligible": int(code == "17"), "evidenceSha256": evidence}
        _write(
            ROOT / "groups" / f"{code}.json",
            {
                "code": code,
                "inventory": inventory,
                "sources": [{"id": code.rjust(36, "a"), "sha256": SOURCE}],
                "stations": [{"id": row["station"], "sha256": SOURCE}],
            },
        )
    doc = {
        "edition": "2006-2025",
        "version": 1,
        "retrieved": "2026-12-24",
        "scope": "national",
        "grid": weather.GRID,
        "inventorySha256": inventory,
        "metadataSha256": {"positions": SOURCE},
        "groups": groups,
        "stationCount": 2,
        "sites": [site],
        "excluded": {omitted: "FU unverified"},
    }
    _write(INDEX, doc)
    return doc


def _install():
    raw = storage.read(OUTPUT / "manifest.json")
    entry = weather.reference(raw)
    for path in OUTPUT.glob("*.gz"):
        storage.replace(weather.ACTIVE / path.name, storage.read(path))
    storage.replace(Path(entry["manifest"]), raw)
    selection = storage.selection()
    selection["active"]["weather"] = entry
    _write(storage.INDEX, selection)
    return entry["sha256"]


def test_cli():
    run = subprocess.run(
        [sys.executable, "-m", "dataviz.pipelines.weather.snapshot", "--help"],
        check=True,
        capture_output=True,
    )
    assert b"promote" in run.stdout


def test_snapshot_schema_and_selected_inventory():
    assert (
        json.loads(Path("schemas/weather.json").read_bytes())
        == weather.Manifest.model_json_schema()
    )
    entry = storage.selection()["active"]["weather"]
    raw = storage.read(Path(entry["manifest"]))
    assert weather.reference(raw) == entry
    doc = weather.Manifest.model_validate_json(raw)
    weather._check(doc, weather._grouped(doc.sites))
    assert {weather.ACTIVE / annual.path for annual in doc.years} <= set(
        weather.ACTIVE.glob("*.gz")
    )
    assert not list(weather.ACTIVE.rglob("*.bin"))


def test_pack_and_promote(batch, capsys):
    cli = CliRunner()
    result = cli.invoke(weather.app, ["pack", "--qualified", str(INPUT), "--output", str(OUTPUT)])
    assert result.exit_code == 0, result.exception
    assert json.loads(result.stdout)["changedYears"] == list(range(2006, 2026))
    _, raw, files = weather.verify(OUTPUT)
    site = batch["sites"][0]
    assert files.keys() == {site["file"]}
    station = files[site["file"]]
    assert station.payload == storage.read(INPUT / site["file"])
    assert base64.b64decode(station.days) == b"\xff" * 913 + b"\x01"
    previous = _install()
    assert weather.load()[1] == raw
    with pytest.raises(ValueError, match="fresh"):
        weather.pack(INPUT, OUTPUT)
    second = OUTPUT.with_name("repeat")
    weather.pack(INPUT, second)
    summary = json.loads(capsys.readouterr().out)
    assert summary["changedYears"] == []
    assert summary["changedBytes"] == summary["changedSources"] == 0
    assert summary["previous"] == summary["sha256"] == previous
    # Lose the final interval. Only the last year and the last day bit should change.
    payload = gzip.compress(b"\x03" * (7305 * 90 - 1) + b"\x00", compresslevel=6, mtime=0)
    digest = storage.digest(payload)
    site.update(file=f"{STATION}.{digest}.bin", sha256=digest, bytes=len(payload))
    storage.replace(INPUT / site["file"], payload)
    _write(INDEX, batch)
    candidate = OUTPUT.with_name("revision")
    weather.pack(INPUT, candidate)
    report = json.loads(capsys.readouterr().out)
    assert report["changedYears"] == [2025]
    assert report["changedBytes"] == next(candidate.glob("2025.*.gz")).stat().st_size
    with pytest.raises(ValueError, match="changed since review"):
        weather.promote(candidate, report["sha256"], SOURCE)
    weather.promote(candidate, report["sha256"], previous)
    assert storage.selection()["active"]["prices"] == {"edition": "test"}
    revised = weather.load()[2][site["file"]]
    assert revised.payload == payload
    assert base64.b64decode(revised.days) == b"\xff" * 913 + b"\x00"
    assert len(list(weather.ACTIVE.glob("*.gz"))) == 21


@pytest.mark.usefixtures("batch")
def test_failed_promotion_preserves_selected_manifest(monkeypatch):
    weather.pack(INPUT, OUTPUT)
    prior = _install()
    current = storage.read(storage.INDEX)
    candidate = OUTPUT.with_name("revision")
    copytree(OUTPUT, candidate)
    path = candidate / "manifest.json"
    doc = json.loads(storage.read(path))
    doc["retrieved"] = "2026-12-25"
    expected = _write(path, doc)
    original = storage.replace

    def fail_index(path, raw):
        if path == storage.INDEX:
            raise OSError("Unwritable index")
        original(path, raw)

    monkeypatch.setattr(storage, "replace", fail_index)
    with pytest.raises(OSError, match="Unwritable index"):
        weather.promote(candidate, expected, prior)
    assert storage.read(storage.INDEX) == current
    assert weather.load() == weather.verify(OUTPUT)


def test_build_rejects_input_drift(batch):
    batch["scope"] = "smoke"
    _write(INDEX, batch)
    with pytest.raises(ValueError, match="complete national"):
        weather.pack(INPUT, OUTPUT)
    batch["scope"] = "national"
    _write(INDEX, batch)
    group = ROOT / "groups/17.json"
    initial = storage.read(group)
    row = json.loads(initial)
    row["sources"] = []
    _write(group, row)
    with pytest.raises(ValueError, match="Group resources"):
        weather.pack(INPUT, OUTPUT)
    storage.replace(group, initial)
    batch["excluded"] = {}
    _write(INDEX, batch)
    with pytest.raises(ValueError, match="Exclusions differ"):
        weather.pack(INPUT, OUTPUT)
    batch["sites"][0]["name"] = "Changed name"
    _write(INDEX, batch)
    with pytest.raises(ValueError, match="qualified location"):
        weather.pack(INPUT, OUTPUT)
    evidence = INPUT / "evidence/17.json"
    _write(evidence, [])
    with pytest.raises(ValueError, match="Mismatched weather evidence"):
        weather.pack(INPUT, OUTPUT)
    assert not OUTPUT.exists()


@pytest.mark.usefixtures("batch")
def test_rejects_invalid_archive_and_metadata():
    weather.pack(INPUT, OUTPUT)
    _install()
    raw = storage.read(OUTPUT / "manifest.json")
    doc = json.loads(raw)
    site = doc["sites"][0]
    site_record = weather.Manifest.model_validate_json(raw).sites[0]
    stations = [{**site, "periods": [{**site, "observationPositions": []}]}]
    assert weather._locations(stations, [site_record]) == {}
    with pytest.raises(ValueError, match="Missing position"):
        weather._locations([], weather.Manifest.model_validate_json(raw).sites)
    selected = storage.selection()
    selected["active"]["weather"]["edition"] = "not selected"
    _write(storage.INDEX, selected)
    with pytest.raises(ValueError, match="selection"):
        weather.load()
    changes = [
        (site, "file", "../escape", "Invalid site"),
        (doc, "stationCount", 100, "national weather census"),
        (doc["groups"]["17"], "eligible", 0, "Incomplete weather group"),
        (site, "bytes", site["bytes"] + 1, "Reassembled"),
        (doc["years"][0], "bytes", 1, "annual file digest"),
        (doc["years"][0], "year", 2007, "one weather file per year"),
    ]
    for row, key, value, message in changes:
        prior = row[key]
        row[key] = value
        _write(OUTPUT / "manifest.json", doc)
        with pytest.raises(ValueError, match=message):
            weather.verify(OUTPUT)
        row[key] = prior


@pytest.mark.usefixtures("batch")
@pytest.mark.parametrize(
    ("content", "message"),
    [
        (b"\x03" * (366 * 90 - 1), "grid size"),
        (b"\x03" * (366 * 90 + 1), "trailing weather"),
        (b"\x05" * (366 * 90), "grid size or status"),
    ],
)
def test_rejects_malformed_leap_year_even_with_matching_digest(content, message):
    weather.pack(INPUT, OUTPUT)
    manifest = OUTPUT / "manifest.json"
    doc = json.loads(storage.read(manifest))
    leap = next(item for item in doc["years"] if item["year"] == 2008)
    payload = gzip.compress(content, compresslevel=6, mtime=0)
    leap.update(sha256=storage.digest(payload), bytes=len(payload))
    storage.replace(OUTPUT / weather.AnnualFile(**leap).path, payload)
    _write(manifest, doc)
    with pytest.raises(ValueError, match=message):
        weather.verify(OUTPUT)


def test_annual_files_sort_sites_independently_of_inventory_order(batch):
    first = weather.Site.model_validate_json(json.dumps(batch["sites"][0]))
    payload = gzip.compress(b"\x04" * (7305 * 90), compresslevel=6, mtime=0)
    digest = storage.digest(payload)
    other = weather.Site.model_validate_json(
        json.dumps(
            {
                **batch["sites"][0],
                "id": "75114001",
                "station": "75114001",
                "sha256": digest,
                "bytes": len(payload),
                "file": f"75114001.{digest}.bin",
            }
        )
    )
    storage.replace(INPUT / other.file, payload)
    OUTPUT.mkdir(parents=True)
    weather._write_years(INPUT, OUTPUT, [other, first])
    for year, days in [(2007, 365), (2008, 366)]:
        path = next(OUTPUT.glob(f"{year}.*.gz"))
        assert gzip.decompress(storage.read(path)) == b"\x03" * (days * 90) + b"\x04" * (days * 90)
