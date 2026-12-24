"""Check the lookup against the exact grids served to readers."""

import base64
import gzip
import json

import pytest

from dataviz.pipelines.weather import assets


def test_directory():
    _, _, files = assets.prepare(fixtures=True)
    for site in json.loads(files["directory.json"])["sites"]:
        mask = base64.b64decode(site["days"])
        grid = gzip.decompress(files["stations/" + site["file"]])
        for day in range(7305):
            assert bool(mask[day // 8] & (1 << (day % 8))) == all(grid[day * 90 : day * 90 + 90])


def test_fixture_digest(monkeypatch, tmp_path):
    monkeypatch.setattr(assets, "FIXTURES", tmp_path)
    (tmp_path / "manifest.json").write_text("{}")
    with pytest.raises(ValueError, match="Unreviewed"):
        assets.prepare(fixtures=True)


def test_wrong_opening(monkeypatch):
    monkeypatch.setattr(
        assets.snapshot, "load", lambda: ("test", b'{"sites":[{"id":"other"}]}', {})
    )
    with pytest.raises(ValueError, match="Missing opening"):
        assets.prepare(fixtures=False)
