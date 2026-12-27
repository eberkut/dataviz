"""Rebuild the observation panel offline and check the fixed publication against source totals."""

import json
import shutil
import subprocess
import sys
from itertools import permutations
from pathlib import Path

import duckdb
import pytest
from typer.testing import CliRunner

from dataviz import catalog, storage
from dataviz.pipelines.bytes import __main__ as cli
from dataviz.pipelines.bytes import snapshot as db
from dataviz.pipelines.bytes import source


def test_selected_panel():
    assert Path("schemas/bytes.json").read_bytes() == storage.pretty(db.Bytes.model_json_schema())
    data = catalog.LOADERS["bytes"]("production")
    assert data == catalog.LOADERS["bytes"]("fixtures")
    places = json.loads(data.raw)["places"]
    rows = [row for year in places.values() for row in year if row]
    assert (len(places), len(rows), sum(row[0] for row in rows)) == (246, 2858, 1_255_279_868)
    assert "XK" in places
    panel = [year for year in places.values() if all(row and row[0] >= 10000 for row in year)]
    assert len(panel) == 79
    assert sum(row[0] for year in panel for row in year) == 1_247_909_846
    tradeoffs = advantages = strong = 0
    for a, b in permutations(panel, 2):
        pairs = list(zip(a, b, strict=True))
        if all(x[1] > y[1] for x, y in pairs):
            tradeoffs += all(x[2] > y[2] for x, y in pairs)
            advantages += all(x[2] < y[2] for x, y in pairs)
            strong += all(5 * x[1] >= 6 * y[1] and 5 * x[2] >= 6 * y[2] for x, y in pairs)
    assert (tradeoffs, advantages, strong) == (466, 1866, 252)


def test_integrity(tmp_path, monkeypatch):
    shutil.copytree(db.ACTIVE, tmp_path / db.ACTIVE)
    shutil.copy(storage.INDEX, tmp_path / storage.INDEX)
    monkeypatch.chdir(tmp_path)
    hardware = db.ACTIVE / "hardware.json"
    hardware.write_bytes(hardware.read_bytes() + b" ")
    with pytest.raises(ValueError, match="provenance"):
        db.load()
    (db.ACTIVE / "manifest.json").write_bytes(b"{}")
    with pytest.raises(ValueError, match="reference"):
        db.load()


def test_fetch(tmp_path, monkeypatch):
    link = tmp_path / "link"
    link.symlink_to(tmp_path)
    with pytest.raises(ValueError, match="Unsafe"):
        source.acquire(link)
    calls = []

    def download(_client, url, path, limit):
        size, digest = db.PINS[path.name]
        assert limit == size
        calls.append(url)
        return digest

    monkeypatch.setattr(source, "download", download)
    result = CliRunner().invoke(cli.app, ["fetch", "--archive", str(tmp_path / "sources")])
    assert result.exit_code == 0
    assert len(calls) == 12
    assert "/20251201T000000Z/20260101T000000Z/downloads_by_country/" in calls[1]
    monkeypatch.setattr(source, "download", lambda *_: "different")
    with pytest.raises(ValueError, match="digest"):
        source.acquire(tmp_path / "different")


def test_replay(tmp_path, monkeypatch):
    hardware = (db.ACTIVE / "hardware.json").resolve()
    monkeypatch.chdir(tmp_path)
    db.ACTIVE.mkdir(parents=True)
    shutil.copy(hardware, db.ACTIVE)
    pins = {}
    with duckdb.connect() as con:
        for i, name in enumerate(db.PINS):
            con.execute(
                """COPY (SELECT 'XK' AS country_code, ?::BIGINT AS sample_count,
                    6.1234567::DOUBLE AS download_p50, 8.918::DOUBLE AS latency_p50
                    UNION ALL SELECT 'GB', 10000, 50.0, 7.0
                    UNION ALL SELECT 'FR', 20000, 100.0, 10.0)
                    TO ? (FORMAT PARQUET)""",
                [i + 1, name],
            )
            raw = Path(name).read_bytes()
            pins[name] = (len(raw), storage.digest(raw))
    monkeypatch.setattr(db, "PINS", pins)
    out = Path(".local/candidate/replay")
    cli.replay(tmp_path, out)
    result = (out / "bytes.json").read_bytes()
    assert json.loads(result)["places"]["XK"] == [[i + 1, 6_123_457, 8918] for i in range(12)]
    assert (out / "manifest.json").read_bytes() == db.manifest(result)
    with pytest.raises(ValueError, match="new candidate"):
        cli.replay(tmp_path, out)
    next(iter(tmp_path.glob("*.parquet"))).write_bytes(b"changed")
    with pytest.raises(ValueError, match="M-Lab file"):
        source.transform(tmp_path)


def test_invalid_parquet(tmp_path):
    path = tmp_path / "invalid.parquet"
    with duckdb.connect() as con:
        con.execute("""CREATE TABLE observations(country_code VARCHAR, sample_count BIGINT,
                   download_p50 DOUBLE, latency_p50 DOUBLE)""")
        for tests, rate, latency in [
            (0, 2, 3),
            (1, float("nan"), 3),
            (1, 3, None),
            (1, 2, -1),
            (1, 2, 3),
        ]:
            con.execute("DELETE FROM observations")
            con.execute("INSERT INTO observations VALUES ('FR', ?, ?, ?)", [tests, rate, latency])
            if tests == 1 and rate == 2 and latency == 3:
                con.execute("INSERT INTO observations SELECT * FROM observations")
            con.execute("COPY observations TO ? (FORMAT PARQUET)", [str(path)])
            with pytest.raises(ValueError, match="Invalid or duplicate"):
                source._records(con, path)
        con.execute("ALTER TABLE observations ALTER sample_count TYPE DOUBLE")
        con.execute("COPY observations TO ? (FORMAT PARQUET)", [str(path)])
        with pytest.raises(ValueError, match="column types"):
            source._records(con, path)


def test_cli_rejects_output_outside_candidates(tmp_path):
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "dataviz.pipelines.bytes",
            "replay",
            "--archive",
            ".",
            "--output",
            "unsafe",
        ],
        cwd=tmp_path,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0
    assert "Select a directory below .local/candidate/" in result.stderr
    assert not (tmp_path / "unsafe").exists()
