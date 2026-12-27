"""Reproduce the compact observation panel from pinned M-Lab country summaries."""

import ssl
from itertools import combinations
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb
import httpx2

from dataviz import storage
from dataviz.download import download

from . import snapshot as db

MINIMUM = 1_000
type Row = tuple[int, float, float]


def acquire(archive: Path) -> None:
    if archive.absolute() != archive.resolve():
        raise ValueError("Unsafe archive directory")
    archive.mkdir(parents=True)
    context = ssl.create_default_context()
    with httpx2.Client(verify=context, timeout=60) as client:
        for name, (size, digest) in db.PINS.items():
            if download(client, db.url(name), archive / name, size) != digest:
                raise ValueError(f"Unexpected M-Lab digest for {name}")


def _records(con: duckdb.DuckDBPyConnection, path: Path) -> dict[str, Row]:
    result = con.execute(
        "SELECT country_code, sample_count, download_p50, latency_p50 FROM read_parquet(?)",
        [str(path)],
    )
    if [str(col[1]) for col in result.description] != ["VARCHAR", "BIGINT", "DOUBLE", "DOUBLE"]:
        raise ValueError("Unexpected M-Lab column types")
    rows: dict[str, Row] = {}
    for code, tests, rate, latency in result.fetchall():
        if (
            not code
            or code in rows
            or not tests
            or tests < 1
            or not all(n and isfinite(n) and n > 0 for n in (rate, latency))
        ):
            raise ValueError(f"Invalid or duplicate M-Lab row for {code}")
        rows[code] = (tests, rate, latency)
    return rows


def _comparison(a: Row, b: Row) -> tuple[bool, ...]:
    return tuple(
        check
        for x, y in zip(a[1:], b[1:], strict=True)
        for check in (x > y, x < y, 5 * max(x, y) >= 6 * min(x, y))
    )


def _project(months: list[dict[str, Row]]) -> dict[str, db.Series]:
    places: dict[str, db.Series] = {}
    for i, month in enumerate(months):
        for code, (tests, rate, latency) in month.items():
            places.setdefault(code, [None] * db.MONTHS)[i] = (
                tests,
                round(rate * 1_000_000),
                round(latency * 1000),
            )

    # The smallest complete panel threshold includes every pair offered at higher floors.
    panel = [
        code for code, year in places.items() if all(row and row[0] >= MINIMUM for row in year)
    ]
    for a, b in combinations(panel, 2):
        for i, month in enumerate(months):
            x, y = places[a][i], places[b][i]
            if x and y and _comparison(month[a], month[b]) != _comparison(x, y):
                raise ValueError(
                    f"Rounding changes the comparison for {a} and {b} in month {i + 1}"
                )
    return dict(sorted(places.items()))


def transform(archive: Path) -> db.Bytes:
    # Parse only the exact bytes verified here. DuckDB also interprets globs in path parameters.
    months = []
    with TemporaryDirectory() as tmp, duckdb.connect() as con:
        for name, (size, digest) in db.PINS.items():
            raw = storage.read(archive / name)
            if len(raw) != size or storage.digest(raw) != digest:
                raise ValueError(f"Unexpected M-Lab file for {name}")
            path = Path(tmp) / name
            path.write_bytes(raw)
            months.append(_records(con, path))
    return db.Bytes(edition=db.EDITION, hardware=db.hardware(), places=_project(months))
