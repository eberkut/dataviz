"""Protect the reviewed accounts and exercise the offline FIGARO replay boundary."""

import gzip
import json
import shutil
import subprocess
import sys
from collections import Counter
from itertools import product
from pathlib import Path

import pytest
from typer.testing import CliRunner

from dataviz import catalog, storage
from dataviz.pipelines.figaro import __main__ as cli
from dataviz.pipelines.figaro import snapshot as db
from dataviz.pipelines.figaro import source as s


def test_selected_accounts():
    assert Path("schemas/figaro.json").read_bytes() == storage.pretty(db.Figaro.model_json_schema())
    dataset = catalog.LOADERS["figaro"]("production")
    assert dataset == catalog.LOADERS["figaro"]("fixtures")
    years = json.loads(dataset.raw)["accounts"]
    accounts = [
        a for industries in years.values() for group in industries.values() for a in group.values()
    ]
    assert len(accounts) == 729
    assert min(a["tax"] for a in accounts) < 0
    assert all(abs(sum(a["va"].values()) + a["tax"] - 100) <= 1e-6 for a in accounts)
    vehicles = years["2024"]["C29"]
    for country, expected, boundaries in (
        ("AT", [23.17, 13.76, 39.94, 21.13], [23.17, 36.93, 76.87]),
        ("ES", [18.12, 34.36, 22.07, 23.37], [18.12, 52.47, 74.54]),
    ):
        account = vehicles[country]
        direct = account["direct"]
        home = account["va"][country]
        eu = sum(account["va"][code] for code in vehicles)
        other = sum(v for code, v in account["va"].items() if code not in vehicles)
        assert [round(x, 2) for x in (direct, home - direct, eu - home, other)] == expected
        assert [round(x, 2) for x in (direct, home, eu)] == boundaries
    assert vehicles["AT"]["direct"] == pytest.approx(
        100 * 4089.330 / (13517.935 + 4089.330 + 44.769)
    )
    assert vehicles["AT"]["outputBn"] == pytest.approx(17.652034)


def test_foreign_origins_and_residual():
    sectors = json.loads(db.load()[1])["accounts"]["2024"]
    residual = 0
    leaders = {}
    for sector, countries in sectors.items():
        counts = Counter()
        for country, account in countries.items():
            va = account["va"]
            named = va.keys() - {country, "WRL_REST"}
            leader = max(named, key=va.__getitem__)
            counts[leader] += 1
            residual += va["WRL_REST"] > va[leader]
        leaders[sector] = [counts[code] for code in ("DE", "CN", "US")]
    assert residual == 120
    assert leaders["C29"] == [20, 3, 2]
    assert leaders["C13-15"] == [9, 10, 3]
    estonia = sectors["C26"]["EE"]["va"]
    assert [round(estonia[code], 2) for code in ("CN", "FI")] == [11.69, 5.43]


@pytest.mark.parametrize(
    ("field", "replacement", "message"),
    [
        ("direct", 101, "domestic supplier"),
        ("tax", 50, "sum to 100"),
        ("outputBn", 0, "greater than"),
        ("d1", {}, "Extra inputs"),
        ("va", {"AT": 99}, "at least 50"),
    ],
)
def test_invalid_account(field, replacement, message):
    data = json.loads(db.load()[1])
    data["accounts"]["2024"]["C29"]["AT"][field] = replacement
    with pytest.raises(ValueError, match=message):
        db.Figaro.model_validate(data)


def test_selected_digest_chain(tmp_path, monkeypatch):
    shutil.copytree(db.ACTIVE, tmp_path / db.ACTIVE)
    shutil.copy(storage.INDEX, tmp_path / storage.INDEX)
    monkeypatch.chdir(tmp_path)
    (db.ACTIVE / "figaro.json").write_bytes(b"{}")
    with pytest.raises(ValueError, match="payload"):
        db.load()
    (db.ACTIVE / "manifest.json").write_bytes(b"{}")
    with pytest.raises(ValueError, match="reference"):
        db.load()


def test_fetch_and_transform(tmp_path, monkeypatch):
    # Keep every selected industry. Other industries are unnecessary in this synthetic economy.
    monkeypatch.setattr(s, "INDUSTRIES", db.SECTORS)
    users = list(product(db.SECTORS, db.ORIGINS))
    flows = {("C29", "ES", "C29", "AT"): 153.390, ("C29", "AT", "C29", "ES"): 78.566}
    rows = [s.HEADER + "\t2022\t2023\t2024", "A,P51G,C29,AT,MIO_EUR,AT\t9\t9\t9"]
    for use, dest in users:
        for supply, origin in users:
            value = flows.get((supply, origin, use, dest), 0)
            rows.append(f"A,{use},{supply},{dest},MIO_EUR,{origin}\t0\t0\t{value}")
        for code in s.DOMESTIC:
            value = 100 if code == "D1" else 0
            rows.append(f"A,{use},{code},{dest},MIO_EUR,DOM" + f"\t{value}" * 3)
    files = {"bulk.gz": gzip.compress("\n".join(rows).encode()), "metadata.htm": b"metadata"}
    for name, raw in files.items():
        monkeypatch.setitem(s.SOURCES[name], "bytes", len(raw))
        monkeypatch.setitem(s.SOURCES[name], "sha256", storage.digest(raw))

    def download(_client, url, path, limit):
        assert url == s.SOURCES[path.name]["url"]
        assert limit == len(files[path.name])
        path.write_bytes(files[path.name])
        return storage.digest(files[path.name])

    monkeypatch.setattr(s, "download", download)
    archive = tmp_path / "archive"
    CliRunner().invoke(cli.app, ["fetch", "--archive", str(archive)], catch_exceptions=False)
    result = s.transform(archive)
    assert result.accounts["2022"]["C29"]["AT"].direct == 100
    assert result.accounts["2024"]["C29"]["AT"].direct == pytest.approx(10000 / 253.390)


def test_replay_preserves_selection(tmp_path, monkeypatch, capsys):
    shutil.copytree(db.ACTIVE, tmp_path / db.ACTIVE)
    shutil.copy(storage.INDEX, tmp_path / storage.INDEX)
    monkeypatch.chdir(tmp_path)
    original = db.load()[1]
    result = db.Figaro.model_validate_json(original)
    monkeypatch.setattr(s, "transform", lambda _folder: result)
    output = Path(".local/candidate/replay")
    cli.replay(tmp_path, output)
    assert json.loads(capsys.readouterr().out) == {
        "maxDifference": 0,
        "sha256": storage.digest(original),
    }
    assert (output / "figaro.json").read_bytes() == original
    assert (output / "manifest.json").read_bytes() == db.manifest(original)
    with pytest.raises(ValueError, match="new candidate"):
        cli.replay(tmp_path, output)
    result.accounts["2022"]["C26"]["EE"].va["CN"] += 1e-7
    with pytest.raises(ValueError, match="differs"):
        cli.replay(tmp_path, output / "changed")
    assert not (output / "changed").exists()
    assert db.load()[1] == original


def test_module_help():
    subprocess.run(
        [sys.executable, "-m", "dataviz.pipelines.figaro", "--help"],
        check=True,
        capture_output=True,
    )
