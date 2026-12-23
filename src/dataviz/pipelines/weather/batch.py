"""Measure geographic partitions without promoting data into the website."""

import gzip
import json
import re
import resource
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event

import duckdb
import numpy as np

from dataviz import storage
from dataviz.pipelines.weather import observations as obs
from dataviz.pipelines.weather import source

REFERENCES = {"29075001": [85, 99, 120, 140], "75114001": [108, 118, 129, 136]}
VERSION = 2
GRID = {
    "start": "2006-01-01T00:00",
    "slots": obs.SLOTS,
    "stepMinutes": 6,
    "stamp": "end",
    "codec": "gzip-uint8",
}
MAX_STATUS = 4
METRO_WIDTH = 2


def _station(db: duckdb.DuckDBPyConnection, code: str, station: str, output: Path) -> dict:
    values, qa = obs.series(db, station)
    locations = obs.locations(db, station)
    raw = gzip.compress(values.tobytes(), compresslevel=6, mtime=0)
    storage.replace(output / f"{code}-{station}.bin", raw)
    return {
        "id": station,
        "bytes": len(raw),
        "sha256": storage.digest(raw),
        "locations": locations,
        "locationChanges": obs.location_changes(locations),
        **qa,
        **obs.coverage(values, metropolitan=len(code) == METRO_WIDTH),
    }


def _scratch_peak(folder: Path, stop: Event) -> int:
    """Sample raw transfers, DuckDB files and temporary spills until extraction ends."""
    peak = 0
    while True:
        size = 0
        for path in folder.rglob("*"):
            # DuckDB can remove a spill between traversal and stat.
            with suppress(FileNotFoundError):
                if path.is_file():
                    size += path.stat().st_size
        peak = max(peak, size)
        if stop.wait(0.25):
            return peak


def census(ids: set[str]) -> dict:
    return {"count": len(ids), "sha256": storage.digest(storage.pretty(sorted(ids)))}


def process(inventory: Path, code: str, output: Path) -> None:
    start = time.monotonic()
    raw = storage.read(inventory)
    data = json.loads(raw)
    if not re.fullmatch(r"[0-9]{2,3}", code) or code not in data["groups"]:
        raise ValueError("Unknown group")
    records = [r for r in data["resources"] if r["code"] == code]
    with (
        TemporaryDirectory() as tmp,
        duckdb.connect(
            str(Path(tmp) / "group.db"),
            config={
                "threads": 1,
                "memory_limit": "1.2GB",
                "max_temp_directory_size": "6GB",
                "preserve_insertion_order": False,
            },
        ) as db,
        ThreadPoolExecutor(max_workers=1) as pool,
    ):
        stop = Event()
        peak = pool.submit(_scratch_peak, Path(tmp), stop)
        try:
            sources = source.load(db, records, Path(tmp))
            expected = census({key for item in sources for key in item["stationIds"]})
            stations = [
                _station(db, code, station, output)
                for (station,) in db.execute(
                    "SELECT DISTINCT station FROM readings ORDER BY station"
                ).fetchall()
            ]
        finally:
            stop.set()
    if not stations:
        raise ValueError("No station observations for this edition")
    result = {
        "version": VERSION,
        "grid": GRID,
        "code": code,
        "inventory": storage.digest(raw),
        "basis": "UTC" if len(code) == METRO_WIDTH else "FU",
        "stations": stations,
        "census": expected,
        "sources": sources,
        "seconds": time.monotonic() - start,
        "peakRSSKiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "sampledPeakScratchBytes": peak.result(),
    }
    manifest = storage.pretty(result)
    if len(manifest) > storage.MAX_FILE_BYTES:
        raise ValueError(
            f"Group {code} exceeds the collector size limit. Inspect location histories."
        )
    storage.replace(output / f"{code}.json", manifest)


def decode(file: Path, station: dict) -> np.ndarray:
    payload = storage.read(file)
    if len(payload) != station["bytes"] or storage.digest(payload) != station["sha256"]:
        raise ValueError("Weather digest mismatch")
    with gzip.open(file) as binary:
        values = np.frombuffer(binary.read(obs.SLOTS + 1), dtype=np.uint8)
    if values.size != obs.SLOTS or values.max() > MAX_STATUS:
        raise ValueError("Invalid six-minute grid")
    return values
