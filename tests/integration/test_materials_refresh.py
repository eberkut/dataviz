import gzip
import json
import subprocess
import sys
from datetime import date
from pathlib import Path
from unittest.mock import Mock

import httpx2
import pytest
from typer.testing import CliRunner

from dataviz import storage
from dataviz.pipelines.materials import snapshot as db
from dataviz.pipelines.materials import source as s
from dataviz.pipelines.materials.__main__ import app

CANDIDATE = Path(".local/candidate/materials")
RETRIEVED = date(2013, 5, 1)


def test_pipeline_credit_requires_matching_git_blob(monkeypatch):
    transform = Path(s.__file__).read_bytes()
    revision = "a" * 40
    git = Mock(return_value=subprocess.CompletedProcess([], 0, stdout=transform))
    monkeypatch.setattr(subprocess, "run", git)
    assert storage.Pipeline.record(s.__file__, revision) == storage.Pipeline(
        commit=revision, sha256=storage.digest(transform)
    )
    git.return_value.stdout = b"previous source"
    assert storage.Pipeline.record(s.__file__, revision).commit is None


def test_selected_materials():
    assert Path("schemas/materials.json").read_bytes() == storage.pretty(
        s.Materials.model_json_schema()
    )
    edition, raw = db.load()
    data = s.Materials.model_validate_json(raw)
    assert edition == "2024"
    assert db.coverage(data) == {
        "start": 2010,
        "productsEnd": 2024,
        "countriesEnd": 2025,
        "latestCommonYear": 2024,
        "cells": 13_539,
        "flags": {"e": 1, "i": 440},
        "missing": 27,
    }
    assert data.countries["2024"]["FR"] == {
        "DE": s.Cell(t=155993, flags=""),
        "RMC": s.Cell(t=91738114, flags="i"),
    }
    assert data.countries["2025"]["FR"] == {
        "DE": s.Cell(t=155993, flags="i"),
        "RMC": s.Cell(t=None, flags=""),
    }
    current = data.products["2024"]
    assert current["MF2"]["TOTAL"].t == 669_999_795
    assert current["MF2"]["CPA_F"].t == 124_286_046
    assert current["MF2"]["CPA_C29"].t == 71_476_506
    assert current["MF225"]["CPA_B"].t == -20_496
    assert current["MF2261"]["CPA_C31_32"].t == 43_548_017
    assert current["MF221"]["CPA_F"].t == 56_975_857
    assert current["MF21"]["CPA_F"].t == 39_191_699
    assert current["MF227"]["CPA_F"].t == 5_328_819
    assert current["MF222"]["CPA_F"].t == 3_346_974
    detailed = [
        rows[ore][field].t
        for rows in data.products.values()
        for ore in s.ORES
        for field in s.FINAL_USES
    ]
    assert len(detailed) == 11_520
    assert sum(value is not None and value < 0 for value in detailed) == 184
    national = data.countries["2024"].values()
    assert sum(row["DE"].t == 0 for row in national) == 13


def _bulk(spec, years=(2010, 2011)):
    columns = ",".join([*spec.filters, spec.series, spec.column])
    lines = ["\t".join([columns + "\\TIME_PERIOD", *map(str, years)])]
    for item in spec.items:
        for field in spec.fields:
            key = ",".join([*spec.filters.values(), item, field])
            amount = len(s.FINAL_USES) if field == "TOTAL" else 1
            if field == "RMC" and item == "DE":
                # Allocate the remaining EU demand after one unit per other country.
                amount = len(s.FINAL_USES) * len(s.ORES) - len(spec.items) + 1
            value = str(amount * len(s.ORES) if item == "MF2" else amount)
            lines.append("\t".join([key, *([value] * len(years))]))
    return ("\n".join(lines) + "\n").encode()


@pytest.fixture
def archive(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    folder = Path("raw")
    folder.mkdir()
    (folder / "env_ac_rmefd.tsv.gz").write_bytes(gzip.compress(_bulk(s.PRODUCTS)))
    (folder / "env_ac_rme.tsv.gz").write_bytes(
        _bulk(s.COUNTRIES).replace(b"FR,RMC\t1", b"FR,RMC\t:")
    )
    data = s.normalize(folder, RETRIEVED)
    db.write(db.ACTIVE, data)
    ref = db.reference(data, storage.read(db.ACTIVE / db.MANIFEST))
    storage.replace(
        storage.INDEX, storage.pretty({"schemaVersion": 1, "active": {"materials": ref}})
    )
    return folder


def _invoke(*args: str | Path):
    result = CliRunner().invoke(app, list(map(str, args)), catch_exceptions=False)
    assert result.exit_code == 0, result.output
    return result.output.strip()


def _promote(report):
    return _invoke(
        "promote",
        "--candidate",
        CANDIDATE,
        "--previous",
        report["previous"],
        "--expected",
        report["expected"],
    )


@pytest.mark.usefixtures("archive")
def test_download_compare_and_promote(monkeypatch):
    def respond(request):
        if str(request.url) == s.PRODUCTS.url:
            return httpx2.Response(200, content=gzip.compress(_bulk(s.PRODUCTS, range(2010, 2013))))
        assert str(request.url) == s.COUNTRIES.url
        countries = _bulk(s.COUNTRIES, range(2010, 2013)).replace(
            b"FR,DE\t1\t1", b"FR,DE\t1.25\t1 i"
        )
        return httpx2.Response(200, content=countries)

    client = httpx2.Client(transport=httpx2.MockTransport(respond))
    monkeypatch.setattr(s.httpx2, "Client", lambda **_kwargs: client)
    report = json.loads(_invoke("refresh", "--output", CANDIDATE))
    assert report["changed"]
    assert report["addedCells"] == 899
    assert report["revisedCells"] == 3
    assert report["largeRevisions"] == ["2010/FR/DE"]
    assert report["examples"]["2010/FR/RMC"]["before"]["t"] is None
    assert report["examples"]["2011/FR/DE"]["after"]["flags"] == "i"
    assert report["coverage"]["latestCommonYear"] == 2012
    assert report == json.loads(_invoke("validate", "--candidate", CANDIDATE))
    with pytest.raises(ValueError, match="new candidate"):
        db.refresh(CANDIDATE)
    with pytest.raises(ValueError, match="since review"):
        db.promote(CANDIDATE, report["previous"], "wrong")
    original = storage.replace

    def interrupt(path, raw):
        if path == storage.INDEX:
            monkeypatch.setattr(storage, "replace", original)
            raise OSError("interrupted")
        original(path, raw)

    monkeypatch.setattr(storage, "replace", interrupt)
    with pytest.raises(OSError, match="interrupted"):
        _promote(report)
    assert db.load()[0] == "2011"
    assert _promote(report) == "Updated"
    assert db.load()[0] == "2012"
    with pytest.raises(ValueError, match="since review"):
        _promote(report)


def test_archive_replay_ignores_unrelated_source_changes(archive):
    path = archive / "env_ac_rme.tsv.gz"
    path.write_bytes(path.read_bytes() + b"A,THS_T,MF2,XX,RMC\t5\t6\n")
    report = json.loads(
        _invoke("replay", "--archive", archive, "--retrieved", "2014-06-01", "--output", CANDIDATE)
    )
    assert report["changedSources"] == ["env_ac_rme"]
    assert not report["changed"]
    assert _promote(report) == "Unchanged"
    output = subprocess.run(  # noqa: S603 - fixed module and test directory
        [
            sys.executable,
            "-m",
            "dataviz.pipelines.materials",
            "validate",
            "--candidate",
            str(CANDIDATE),
        ],
        check=True,
        capture_output=True,
    )
    assert json.loads(output.stdout) == report


def test_reject_stale_and_incomplete_inputs(archive):
    with pytest.raises(ValueError, match="predates"):
        db.refresh(CANDIDATE, replay=(archive, date(2012, 1, 1)))
    (archive / "env_ac_rme.tsv.gz").write_bytes(
        _bulk(s.COUNTRIES).replace(b"FR,DE\t1", b"FR,DE\t:")
    )
    with pytest.raises(ValueError, match="coverage for 2010/FR/DE"):
        db.refresh(CANDIDATE, replay=(archive, RETRIEVED))
    assert not CANDIDATE.exists()
    assert db.load()[0] == "2011"


def test_revalidate_transform_before_promotion(archive):
    report = db.refresh(CANDIDATE, replay=(archive, RETRIEVED))
    path = CANDIDATE / db.MANIFEST
    manifest = json.loads(path.read_bytes())
    manifest["pipeline"]["sha256"] = "0" * 64
    path.write_bytes(storage.pretty(manifest))
    with pytest.raises(ValueError, match="Candidate transform"):
        db.promote(CANDIDATE, report["previous"], storage.digest(path.read_bytes()))


def test_reject_oversized_inputs(archive, monkeypatch):
    compressed_bytes = (archive / "env_ac_rmefd.tsv.gz").stat().st_size
    monkeypatch.setattr(s, "MAX_TSV", compressed_bytes)
    with pytest.raises(ValueError, match="Decompressed"):
        s.normalize(archive, RETRIEVED)
    monkeypatch.setattr(s, "MAX_TSV", 1)
    with pytest.raises(ValueError, match="oversized"):
        s.normalize(archive, RETRIEVED)


@pytest.mark.usefixtures("archive")
@pytest.mark.parametrize(
    ("key", "reason"),
    [
        ("sha256", "provenance"),
        ("edition", "latest"),
        ("2010", "annual"),
        ("MF221", "series"),
        ("TOTAL", "fields"),
        ("CPA_F", "reconcile"),
        ("MF2", "reconcile"),
        ("negative", "Negative"),
    ],
)
def test_recompute_contract_before_loading(key, reason):
    payload = json.loads(db.load()[1])
    row = payload["products"]["2010"]["MF221"]
    if key == "sha256":
        payload[key] = {}
    elif key == "edition":
        payload[key] = "2010"
    elif key == "CPA_F":
        row[key]["t"] += 33
    elif key == "MF2":
        # A seven-tonne difference passes the 64-product check but fails for twelve ores.
        payload["products"]["2010"][key]["CPA_F"]["t"] += 7
    elif key == "negative":
        row["TOTAL"]["t"] = -1
    else:
        for parent in (row, payload["products"]["2010"], payload["products"]):
            parent.pop(key, None)
    with pytest.raises(ValueError, match=reason):
        s.Materials.model_validate_json(json.dumps(payload))


@pytest.mark.usefixtures("archive")
def test_country_totals_reconcile_even_before_the_latest_year():
    payload = json.loads(db.load()[1])
    france = payload["countries"]["2010"]["FR"]["RMC"]
    france["t"] = 1014
    s.Materials.model_validate_json(json.dumps(payload))
    france["t"] += 1
    with pytest.raises(ValueError, match="reconcile"):
        s.Materials.model_validate_json(json.dumps(payload))


@pytest.mark.usefixtures("archive")
def test_detect_inventory_reference_and_manifest_changes():
    storage.replace(storage.INDEX, storage.pretty({"schemaVersion": 1, "active": {}}))
    with pytest.raises(ValueError, match="active materials reference"):
        db.load()
    path = db.ACTIVE / db.MANIFEST
    path.write_bytes(path.read_bytes() + b" ")
    with pytest.raises(ValueError, match="manifest mismatch"):
        db.load()
    (db.ACTIVE / "extra").touch()
    with pytest.raises(ValueError, match="inventory"):
        db.load()
