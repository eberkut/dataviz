"""Cross-check the selected quarterly counts and exercise offline refresh and promotion."""

import gzip
import json
import subprocess
import sys
from dataclasses import replace
from datetime import date
from pathlib import Path
from statistics import mean

import pytest
from typer.testing import CliRunner

from dataviz import storage
from dataviz.pipelines.ports import snapshot as db
from dataviz.pipelines.ports import source as s
from dataviz.pipelines.ports.__main__ import app

CANDIDATE = Path(".local/candidate/ports")
ARCHIVE = Path(".local/downloads/ports")
ALICANTE = "ES_2ESALC"
EU = {
    "AT",
    "BE",
    "BG",
    "CY",
    "CZ",
    "DE",
    "DK",
    "EE",
    "EL",
    "ES",
    "FI",
    "FR",
    "HR",
    "HU",
    "IE",
    "IT",
    "LT",
    "LU",
    "LV",
    "MT",
    "NL",
    "PL",
    "PT",
    "RO",
    "SE",
    "SI",
    "SK",
}


@pytest.fixture(scope="module")
def annual():
    edition, raw = db.load()
    assert edition == "2017-2025"
    assert Path("schemas/ports.json").read_bytes() == storage.pretty(s.Ports.model_json_schema())
    ports = s.Ports.model_validate_json(raw).ports
    assert len(ports) == 235
    assert len(EU) == 27
    assert sum(len(p.years) for p in ports) == 1693
    assert sum(min(q[::2]) == 0 for p in ports for rows in p.years.values() for q in rows) == 7
    return {
        year: {
            p.code: tuple(map(sum, zip(*p.years[str(year)], strict=True)))
            for p in ports
            if str(year) in p.years and p.code != "FI_0FI002"
        }
        for year in range(2017, 2026)
    }


def eu_ports(rows, floor=100_000):
    return {code: r for code, r in rows.items() if code[:2] in EU and r[0] + r[2] >= floor}


def shares(rows, *, pooled):
    return [
        sum(r[i + 1] for r in rows) / sum(r[i] for r in rows)
        if pooled
        else mean(r[i + 1] / r[i] for r in rows)
        for i in (0, 2)
    ]


def test_opening_and_weighting_reversal(annual):
    assert len(annual[2025]) == 181
    selected = eu_ports(annual[2025])
    assert len(selected) == 71
    assert len({code[:2] for code in selected}) == 20
    assert sum(5 * abs(e * o - f * i) >= i * o for i, e, o, f in selected.values()) == 31
    assert selected[ALICANTE] == (96_276, 62_996, 97_144, 18_780)
    es = [r for code, r in selected.items() if code.startswith("ES_")]
    assert len(es) == 13
    assert sum(e * o > f * i for i, e, o, f in es) == 9
    assert shares(es, pooled=False) == pytest.approx([0.4030, 0.2286], abs=0.00005)
    assert shares(es, pooled=True) == pytest.approx([0.2400, 0.2508], abs=0.00005)
    large = [r for r in es if r[0] + r[2] >= 250_000]
    assert len(large) == 9
    for pooled in (True, False):
        inward, outward = shares(large, pooled=pooled)
        assert inward < outward


def test_balanced_panel_and_breaks(annual):
    panel = set.intersection(*(set(eu_ports(rows)) for rows in annual.values()))
    assert len(panel) == 58
    old_codes = {"FR_1FRLEH", "FR_1FRURO", "BE_0BEANR", "BE_0BEZEE"}
    new_codes = {"FR_1FR001", "BE_0BE003"}
    for year, rows in annual.items():
        assert any(p.startswith("UK_") for p in rows) == (year <= 2019)
        assert (old_codes | new_codes) & rows.keys() == (new_codes if year >= 2022 else old_codes)
    for year, expected in [(2017, (0.1826, 0.1451)), (2025, (0.1673, 0.2428))]:
        rows = [annual[year][code] for code in panel]
        assert shares(rows, pooled=True) == pytest.approx(expected, abs=0.00005)
    for codes, pooled, first in [
        (panel, True, 2022),
        (panel - {"NL_0NLRTM"}, True, 2023),
        (panel, False, 2024),
    ]:
        rates = {y: shares([r[code] for code in codes], pooled=pooled) for y, r in annual.items()}
        assert min(y for y, (i, o) in rates.items() if o > i) == first


def _invoke(*args: str | int | Path):
    result = CliRunner().invoke(app, list(map(str, args)), catch_exceptions=False)
    assert result.exit_code == 0, result.output
    return result.output.strip()


def _bulk(*, through=2017, revised=False):
    periods = [f"{y}-Q{q}" for y in range(2017, through + 1) for q in range(1, 5)]
    rows = ["\t".join([s.HEADER, *periods])]
    for code in ("ES", "ES_2ESALC", "ES_2ES888", "PT_0PTCNL"):
        for (direction, load), value in zip(s.SERIES, (100, 20, 90, 35), strict=True):
            cells = [str(value)] * 4
            if revised and code == ALICANTE and (direction, load) == ("IN", "TOTAL"):
                cells[1] = "101"
            if through == 2018:
                cells += [str(value * 200)] * 4
            key = f"Q,TOTAL,{direction},TOTAL,{load},TEU,{code}"
            rows.append("\t".join([key, *cells]))
    rows.extend(["Q,ES,IN,TOTAL,TOTAL,TEU,ES_2ESALC", "Q,TOTAL,IN,TOTAL,TOTAL,BOX,ES_2ESALC"])
    rows.append("Q,TOTAL,IN,TOTAL,TOTAL,TEU,FR_1FR001" + "\t:" * len(periods))
    return gzip.compress("\n".join(rows).encode())


def _labels(name="Alicante", lang="EN"):
    return storage.pretty(
        {
            "extension": {"id": "MAR_GO_QM_C2018", "lang": lang},
            "updated": "2018-01-02T00:00:00+00:00",
            "dimension": {
                "time": {"category": {"index": {"2017-Q1": 0}}},
                "rep_mar": {
                    "category": {
                        "label": {
                            ALICANTE: name,
                            "FR_1FR001": "HAROPA",
                            "ES_2ES888": "Other ports",
                            "PT_0PTCNL": "Caniçal",
                        }
                    }
                },
            },
        }
    )


@pytest.fixture
def archive(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    inputs = {"mar_go_qm_c2018.gz": _bulk(), "labels2018.json": _labels()}

    def save(_client, url, path, limit):
        assert s.sources(2017)[path.name] == url
        assert limit == s.MAX_FILE
        path.write_bytes(inputs[path.name])

    monkeypatch.setattr(s, "download", save)
    _invoke("fetch", "--archive", ARCHIVE, "--through", 2017)
    data, evidence = s.normalize(ARCHIVE, 2017)
    assert [port.code for port in data.ports] == [ALICANTE, "PT_0PTCNL"]
    assert data.ports[0].years["2017"] == [(100, 20, 90, 35)] * 4
    active = db.Edition(
        data, evidence, date(2018, 2, 1), storage.Pipeline.record(s.__file__, None), s.sources(2017)
    )
    active.write(db.ACTIVE)
    storage.replace(
        storage.INDEX,
        storage.pretty({"schemaVersion": 1, "active": {"ports": active.reference, "other": {}}}),
    )
    return inputs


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


def test_refresh_provenance_and_promotion(archive):
    archive["mar_go_qm_c2018.gz"] = _bulk(through=2018, revised=True)
    archive["labels2018.json"] = _labels(name="Alacant")
    report = json.loads(_invoke("refresh", "--through", 2018, "--output", CANDIDATE))
    assert report["changed"]
    assert report["excluded"] == {"2017": {"missing": 1}, "2018": {"missing": 1}}
    assert report["revisedPortYears"] == ["2017/ES_2ESALC"]
    assert report["addedPortYears"] == ["2018/ES_2ESALC", "2018/PT_0PTCNL"]
    assert report["renamed"] == [ALICANTE]
    assert report["entered"] == [ALICANTE, "PT_0PTCNL"]
    assert json.loads(_invoke("validate", "--candidate", CANDIDATE)) == report
    with pytest.raises(ValueError, match="new candidate"):
        db.refresh(CANDIDATE, through=2018)
    with pytest.raises(ValueError, match="since review"):
        _promote({**report, "expected": "wrong"})
    assert _promote(report) == "Updated"
    assert db.load()[0] == "2017-2018"
    assert storage.selection()["active"]["other"] == {}


@pytest.mark.usefixtures("archive")
def test_verified_replay_and_refusal_to_substitute():
    report = json.loads(_invoke("replay", "--archive", ARCHIVE, "--output", CANDIDATE))
    assert not report["changed"]
    assert _promote(report) == "Unchanged"
    raw = subprocess.run(  # noqa: S603 - fixed module and test directory
        [
            sys.executable,
            "-m",
            "dataviz.pipelines.ports",
            "validate",
            "--candidate",
            str(CANDIDATE),
        ],
        capture_output=True,
        check=True,
    )
    assert json.loads(raw.stdout) == report
    (ARCHIVE / "labels2018.json").write_bytes(_labels("Alacant"))
    with pytest.raises(ValueError, match="digests differ"):
        db.refresh(CANDIDATE / "replay", archive=ARCHIVE)


@pytest.mark.usefixtures("archive")
def test_invalid_source_metadata(monkeypatch):
    (ARCHIVE / "labels2018.json").write_bytes(_labels(lang="FR"))
    with pytest.raises(ValueError, match="label source"):
        s.normalize(ARCHIVE, 2017)
    monkeypatch.setattr(s, "MAX_FILE", 1)
    with pytest.raises(ValueError, match="oversized"):
        s.normalize(ARCHIVE, 2017)


@pytest.mark.usefixtures("archive")
def test_review_rejects_lost_coverage_and_stale_sources():
    old = db._read(db.ACTIVE)
    with pytest.raises(ValueError, match="predates"):
        db._compare(replace(old, retrieved=date(2018, 1, 1)), old)
    with pytest.raises(ValueError, match="provenance"):
        _ = replace(old, retrieved=date(2017, 1, 1)).manifest
    new = old.data.model_copy(deep=True)
    new.ports.pop()
    with pytest.raises(ValueError, match="Lost port-year"):
        db._compare(replace(old, data=new), old)
    new = old.data.model_copy(deep=True)
    new.edition = "2017-2018"
    new.ports[0].years["2018"] = new.ports[0].years["2017"]
    with pytest.raises(ValueError, match="Missing reporting country"):
        db._compare(replace(old, data=new), old)


@pytest.mark.usefixtures("archive")
def test_replay_must_reproduce_payload():
    old = db._read(db.ACTIVE)
    old.data.ports[0].name = "Alacant"
    updated = replace(old)
    updated.write(db.ACTIVE)
    storage.replace(
        storage.INDEX, storage.pretty({"schemaVersion": 1, "active": {"ports": updated.reference}})
    )
    with pytest.raises(ValueError, match="Replay does not reproduce"):
        db.refresh(CANDIDATE, archive=ARCHIVE)


@pytest.mark.usefixtures("archive")
def test_tampering():
    index = storage.selection()
    index["active"]["ports"]["sha256"] = "0" * 64
    storage.replace(storage.INDEX, storage.pretty(index))
    with pytest.raises(ValueError, match="active ports reference"):
        db.load()
    payload = db.ACTIVE / db.PAYLOAD
    payload.write_bytes(payload.read_bytes() + b" ")
    with pytest.raises(ValueError, match="manifest mismatch"):
        db.load()
    (db.ACTIVE / "other").touch()
    with pytest.raises(ValueError, match="inventory"):
        db.load()


@pytest.mark.usefixtures("archive")
def test_source_migration_keeps_selected_urls_but_requires_current_candidate_urls(monkeypatch):
    prior = db._read(db.ACTIVE)
    monkeypatch.setattr(s, "API", s.API + "/v2")
    assert db._read(db.ACTIVE).manifest == prior.manifest
    report = db.refresh(CANDIDATE, through=2017)
    assert report["previous"] == prior.reference["sha256"]
    assert db._read(CANDIDATE).urls == s.sources(2017)
    prior.write(CANDIDATE)
    with pytest.raises(ValueError, match="manifest mismatch"):
        db.validate(CANDIDATE)
