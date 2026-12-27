"""Reproduce the fixed water accounts and protect the offline replay boundary."""

import json
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from typer.testing import CliRunner

from dataviz import catalog, storage
from dataviz.pipelines.water import __main__ as cli
from dataviz.pipelines.water import snapshot as db
from dataviz.pipelines.water import source as s


def test_selected_accounts():
    assert Path("schemas/water.json").read_bytes() == storage.pretty(db.Water.model_json_schema())
    data = catalog.LOADERS["water"]("production")
    assert data == catalog.LOADERS["water"]("fixtures")
    basins = json.loads(data.raw)["basins"]
    assert len(basins) == 40
    assert len(db.USES) == 7
    years = [y for profile in basins.values() for y in profile if y is not None]
    assert len(years) == 257
    assert sum(map(len, years)) == 3084
    totals = Counter((any(w for w, _ in y), any(c for _, c in y)) for y in years)
    assert totals == {(True, True): 239, (True, False): 5, (False, False): 13}
    assert [sum(y[6][i] for y in years) for i in range(2)] == [322130, 146784]
    assert [sum(p[i] for y in years for p in y) for i in range(2)] == [3079229, 501937]
    assert basins["Corse"][2] is None
    assert basins["Corse"][0][6] == [10, 0]
    assert sum(w for w, _ in basins["Corse"][0]) == 344
    assert basins["Seine aval"][0] == [[0, 0]] * 12
    assert sum(w for y in basins["rivières d''Ile-de-France"] for w, _ in y) == 155610


def test_integrity(tmp_path, monkeypatch):
    shutil.copytree(db.ACTIVE, tmp_path / db.ACTIVE)
    shutil.copy(storage.INDEX, tmp_path / storage.INDEX)
    monkeypatch.chdir(tmp_path)
    (db.ACTIVE / "water.json").write_bytes(b"{}")
    with pytest.raises(ValueError, match="payload"):
        db.load()
    (db.ACTIVE / "manifest.json").write_bytes(b"{}")
    with pytest.raises(ValueError, match="reference"):
        db.load()


def test_fetch(tmp_path, monkeypatch):
    archive = tmp_path / "archive"
    link = tmp_path / "link"
    link.symlink_to(archive)
    with pytest.raises(ValueError, match="Unsafe"):
        s.acquire(link)

    def download(_client, url, path, limit):
        assert url == db.URL
        assert limit == db.SIZE
        assert path == archive / "data.xlsx"
        return "incorrect"

    monkeypatch.setattr(s, "download", download)
    with pytest.raises(ValueError, match="differs"):
        CliRunner().invoke(cli.app, ["fetch", "--archive", str(archive)], catch_exceptions=False)
    monkeypatch.setattr(s, "download", lambda *_: db.SHA256)
    s.acquire(tmp_path / "second")


def test_transform(tmp_path, monkeypatch):
    raw = db.load()[1]
    archive = tmp_path
    path = archive / "data.xlsx"
    path.write_bytes(b"!" * db.SIZE)
    with pytest.raises(ValueError, match="differs"):
        s.transform(archive)

    # Reconstruct a small XLSX container with consumption rows in reverse order.
    labels = [s.UNITS, s.WEATHER, *s.HEADER[:3], *db.HAS_ENERGY, *db.USES, *s.MONTHS]

    def row(basin, use, month, volume):
        keys = "".join(
            f'<c r="{column}1" t="s"><v>{labels.index(label)}</v></c>'
            for column, label in zip("ABC", (basin, use, month), strict=True)
        )
        return f'<row>{keys}<c r="D1"><v>{volume}</v></c><c r="E1"><v>999</v></c></row>'

    with ZipFile(path, "w", ZIP_DEFLATED) as workbook:
        workbook.writestr(
            "xl/workbook.xml",
            '<sheets><sheet name="A lire"/><sheet name="Prélèvements"/>'
            '<sheet name="Consommations"/></sheets>',
        )
        workbook.writestr(
            "xl/sharedStrings.xml", "<sst>" + "".join(f"<si>{v}</si>" for v in labels) + "</sst>"
        )
        for i in range(2):
            rows = [
                row(basin, use, month, pair[i] / 100)
                for basin, profile in json.loads(raw)["basins"].items()
                for use, year in zip(db.USES, profile, strict=True)
                if year
                for month, pair in zip(s.MONTHS, year, strict=True)
            ]
            if i:
                rows.reverse()
            workbook.writestr(
                f"xl/worksheets/sheet{i + 2}.xml",
                "<sheet>" + row(*s.HEADER) + "".join(rows) + "</sheet>",
            )
    with monkeypatch.context() as patch:
        patch.setattr(db, "SIZE", path.stat().st_size)
        patch.setattr(db, "SHA256", storage.digest(path.read_bytes()))
        result = s.transform(archive)
        assert result.encode() == raw
        patch.setattr(s, "UNITS", "litres")
        with pytest.raises(ValueError, match="units"):
            s.transform(archive)


def test_replay(tmp_path, monkeypatch, capsys):
    shutil.copytree(db.ACTIVE, tmp_path / db.ACTIVE)
    shutil.copy(storage.INDEX, tmp_path / storage.INDEX)
    monkeypatch.chdir(tmp_path)
    raw = db.load()[1]
    archive = tmp_path
    result = db.Water.model_validate_json(raw)
    monkeypatch.setattr(s, "transform", lambda _: result)
    output = Path(".local/candidate/replay")
    cli.replay(archive, output)
    assert capsys.readouterr().out.strip() == storage.digest(raw)
    assert (output / "water.json").read_bytes() == raw
    assert (output / "manifest.json").read_bytes() == db.manifest(raw)
    with pytest.raises(ValueError, match="new candidate"):
        cli.replay(archive, output)
    result.basins.pop("Corse")
    with pytest.raises(ValueError, match="differs"):
        cli.replay(archive, output / "changed")
    assert not (output / "changed").exists()
    assert db.load()[1] == raw


def test_module_help():
    subprocess.run(
        [sys.executable, "-m", "dataviz.pipelines.water", "--help"],
        check=True,
        capture_output=True,
    )
