"""Build the station lookup from the exact daily grids served to readers."""

import base64
import gzip
import json
from pathlib import Path

from pydantic import TypeAdapter

from dataviz import storage
from dataviz.pipelines.weather import snapshot
from dataviz.pipelines.weather.contract import SLOTS_PER_DAY, Site, read_grid

ROOT = Path("data/weather")
FIXTURES = Path("tests/fixtures/weather")
OUTLINES = "regions-100m.geojson.gz"
PLACES = "places.json"
OPENING = "17300009"


def _checked(path: Path, expected: str) -> bytes:
    raw = storage.read(path)
    if storage.digest(raw) != expected:
        raise ValueError(f"Unreviewed geographic index: {path.name}")
    return raw


def _mask(raw: bytes) -> str:
    grid = gzip.decompress(raw)
    days = len(grid) // SLOTS_PER_DAY
    bits = bytearray((days + 7) // 8)
    for day in range(days):
        start = day * SLOTS_PER_DAY
        if grid.find(b"\0", start, start + SLOTS_PER_DAY) < 0:
            bits[day // 8] |= 1 << (day % 8)
    return base64.b64encode(bits).decode()


def prepare(*, fixtures: bool) -> tuple[str, bytes, dict[str, bytes]]:
    if fixtures:
        raw = _checked(
            FIXTURES / "manifest.json",
            "947e0bb05ef6db6ba4774798cf30b4532ab721cb8bb50acf107245c5490cc844",
        )
        manifest = json.loads(raw)
        edition = str(manifest["edition"])
        grids = {}
        for site in TypeAdapter(list[Site]).validate_json(json.dumps(manifest["sites"])):
            read_grid(FIXTURES, site)
            grids[site.file] = storage.read(FIXTURES / site.file)
    else:
        edition, raw, grids = snapshot.load()
        manifest = json.loads(raw)
    sites = manifest["sites"]
    if not fixtures:
        sites.sort(key=lambda s: s["id"] != OPENING)
        if sites[0]["id"] != OPENING:
            raise ValueError("Missing opening station")
    directory = {
        "manifestSha256": storage.digest(raw),
        "sites": [s | {"days": _mask(grids[s["file"]])} for s in sites],
        "excluded": manifest.get("excluded", []),
    }
    files = {"stations/" + name: grid for name, grid in grids.items()}
    files["directory.json"] = json.dumps(
        directory, ensure_ascii=False, separators=(",", ":")
    ).encode()
    files[OUTLINES] = _checked(
        ROOT / "locator" / OUTLINES,
        "52ec7200994624753908c9cc1f7dd88d090abddb348c7e757d1eb60190f3bc74",
    )
    if not fixtures:
        files[PLACES] = _checked(
            ROOT / "places" / PLACES,
            "2e5b26e735ac3c026656f504363fa2c996d2f63b9c509acb76573fbf7df84fca",
        )
    return edition, raw, files
