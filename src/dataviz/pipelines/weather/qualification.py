"""Screen dated sites from a verified batch before building an independent candidate."""

import gzip
import math
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from hashlib import file_digest
from typing import TYPE_CHECKING

import duckdb
import numpy as np
import typer
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationInfo, field_validator

from dataviz import storage
from dataviz.pipelines.weather import batch, report, source
from dataviz.pipelines.weather import observations as obs
from dataviz.pipelines.weather.__main__ import Location, destination
from dataviz.pipelines.weather.contract import GRID, Site

if TYPE_CHECKING:
    from pathlib import Path

# Météo-France station histories retrieved 23 December 2026. A later revision
# can move a gauge retrospectively, changing which sites and dates qualify.
METADATA = {
    "fiches.json": "cb411d21ce582e14cd33dad8bf4f526df37fabd1408edd00ef69dbe0af8d86ce",
    "fiches_type5.json": "908b28b5c6862623ec1b1bf2493104f6413fe024801664e06c70fd4d4274d8b2",
}
LAST = obs.DATES[-1]
DAY = timedelta(days=1)
CALENDAR = np.array([d.month * 100 + d.day for d in obs.DATES])
# One bit per year counts distinct calendar years in a seven-day selection.
# A late December week can include complete dates in two different years.
YEAR = np.left_shift(np.uint32(1), (obs.MONTHS // 12).astype(np.uint32))
WEEK = np.arange(obs.DAYS)[:, None] + np.arange(7)
EXPECTED = np.bincount(CALENDAR)
EXPECTED_WEEK = np.bincount(CALENDAR, weights=(WEEK < obs.DAYS).sum(axis=1))


class Position(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    altitude: int
    start: date = Field(alias="dateDebut")
    end: date = Field(alias="dateFin")

    @field_validator("start", "end", mode="before")
    @classmethod
    def calendar_day(cls, value: str, info: ValidationInfo) -> date:
        if info.field_name == "end" and value == "":
            return date.max
        return date.fromisoformat(value.removesuffix(" 00:00:00"))

    @property
    def span(self) -> slice:
        return slice((self.start - obs.START).days, (self.end - obs.START).days + 1)

    @property
    def point(self) -> tuple[float, float, int]:
        return self.latitude, self.longitude, self.altitude


POSITIONS = TypeAdapter(list[Position])
type Histories = dict[str, tuple[str, list[Position]]]
REVIEWED = TypeAdapter(dict[str, tuple[str, list[Position]] | None])
POSITIONS_SHA256 = "11c784fac61fb700345d29e2ac02673b7bb6ed5e938b95b81bf8268da5fd84ea"


def _reviewed(path: Path, ids: list[str], codes: set[str]) -> Histories:
    raw = storage.read(path)
    if storage.digest(raw) != POSITIONS_SHA256:
        raise ValueError("Unreviewed station positions")
    rows = REVIEWED.validate_json(raw)
    # A null record was explicitly reviewed. A new ID needs a fresh catalogue join.
    prefixes = tuple(codes)
    if {key for key in rows if key.startswith(prefixes)} != set(ids):
        raise ValueError("Station roster changed. Review the dated positions.")
    return {key: record for key in ids if (record := rows[key]) is not None}


def _periods(history: str) -> list[Position]:
    periods = []
    for pos in POSITIONS.validate_json(history):
        if pos.start > pos.end:
            raise ValueError("Inverted station dates")
        if pos.start <= LAST and pos.end >= obs.START:
            pos.start = max(obs.START, pos.start)
            pos.end = min(LAST, pos.end)
            periods.append(pos)
    merged: list[Position] = []
    for pos in sorted(periods, key=lambda p: (p.start, p.end)):
        # A new record with the same coordinates and elevation need not be a move.
        if merged and merged[-1].end + DAY == pos.start and merged[-1].point == pos.point:
            merged[-1].end = pos.end
        else:
            merged.append(pos)
    return merged


def _histories(directory: Path, ids: list[str]) -> Histories:
    paths = [directory / name for name in METADATA]
    for path in paths:
        if path.absolute() != path.resolve() or not path.is_file():
            raise ValueError("Missing or unsafe station history")
        with path.open("rb") as stream:
            if file_digest(stream, "sha256").hexdigest() != METADATA[path.name]:
                raise ValueError("Station history changed. Review the dated positions.")
    with duckdb.connect() as db:
        records = db.execute(
            """
            SELECT id, nom, positions FROM read_json(?, format='array', columns={
                id:'VARCHAR', nom:'VARCHAR', positions:'JSON'
            }) WHERE id IN (SELECT unnest(?))
            """,
            [[str(p.resolve()) for p in paths], ids],
        ).fetchall()
    result: Histories = {}
    for station, name, history in records:
        if station in result or not name:
            raise ValueError("Ambiguous station metadata")
        result[station] = (name, _periods(history))
    return result


def _support(complete: np.ndarray) -> dict:
    """Count qualifying calendar starts, including weeks crossing New Year."""
    daily = np.bincount(CALENDAR[complete], minlength=len(EXPECTED))
    dates = (daily >= obs.MIN_SHARE * EXPECTED) & (daily >= obs.MIN_YEARS)
    # Pad the last six starts with unknown slots, outside the denominator.
    year_bits = np.pad(YEAR * complete, (0, 6))[WEEK]
    totals = np.bincount(CALENDAR, weights=np.count_nonzero(year_bits, axis=1))
    years = np.zeros(len(EXPECTED), dtype=np.uint32)
    np.bitwise_or.at(years, CALENDAR, np.bitwise_or.reduce(year_bits, axis=1))
    weeks = (totals >= obs.MIN_SHARE * EXPECTED_WEEK) & (np.bitwise_count(years) >= obs.MIN_YEARS)
    return {
        "completeDays": int(complete.sum()),
        "completeByMonth": np.bincount(obs.MONTHS[complete], minlength=240).tolist(),
        "eligible": obs.comparable(complete, obs.MONTHS),
        "eligibleDates": int(dates.sum()),
        "eligibleWeeks": int(weeks.sum()),
        "januaryDays": int(complete[obs.JANUARY].sum()),
    }


def _coordinates(pos: Position, selected: np.ndarray, locations: list) -> list[dict]:
    """Report each archive position touching at least one complete daytime interval."""
    starts = obs.DAYTIME[selected, 0]
    ends = obs.DAYTIME[selected, -1]
    touched: dict[tuple[float, float, float], np.ndarray] = {}
    for _, lat, lon, alt, first, last in locations:
        # A complete day has readings in all 90 slots, so the intersection
        # of its daytime bounds and a location run cannot contain a gap.
        overlap = (ends >= first) & (starts <= last)
        if overlap.any():
            point = (lat, lon, alt)
            touched[point] = overlap | touched.get(point, False)
    result = []
    for (lat, lon, alt), days in touched.items():
        a = math.sin(math.radians(lat - pos.latitude) / 2) ** 2
        b = math.sin(math.radians(lon - pos.longitude) / 2) ** 2
        h = a + b * math.cos(math.radians(lat)) * math.cos(math.radians(pos.latitude))
        result.append(
            {
                "latitude": lat,
                "longitude": lon,
                "altitude": alt,
                "distanceMetres": round(2 * 6_371_000 * math.asin(min(1, math.sqrt(h)))),
                "completeDays": int(days.sum()),
            }
        )
    return result


def _screen(
    group: dict, row: dict, histories: Histories, groups: Path, output: Path
) -> tuple[dict, list]:
    key = row["id"]
    if not key.startswith(group["code"]):
        raise ValueError("Station and observation group disagree")
    name, periods = histories.get(key, (row["locations"][-1][0], []))
    result = {
        "station": key,
        "name": name,
        "periods": [pos.model_dump(mode="json") for pos in periods],
    }
    if group["basis"] != "UTC":
        return result | {"exclusion": "FU unverified"}, []
    if not periods:
        return result | {"exclusion": "missing metadata"}, []
    grid = batch.decode(groups / f"{group['code']}-{key}.bin", row)
    days = grid[obs.DAYTIME]
    complete = days.all(axis=1)
    active = np.zeros(obs.DAYS, dtype=int)
    for pos in periods:
        active[pos.span] += 1
    result["gapDays"] = int(np.count_nonzero(complete & (active == 0)))
    result["overlapDays"] = int(np.count_nonzero(complete & (active > 1)))
    days[active != 1] = 0
    starts = Counter(pos.start.year for pos in periods)
    sites = []
    for pos, stats in zip(periods, result["periods"], strict=True):
        span = pos.span
        selected = np.zeros(obs.DAYS, dtype=bool)
        selected[span] = complete[span] & (active[span] == 1)
        stats.update(_support(selected))
        stats["observationPositions"] = _coordinates(pos, selected, row["locations"])
        if not (stats["eligibleDates"] or stats["eligibleWeeks"]):
            continue
        suffix = pos.start.strftime("%Y%m%d" if starts[pos.start.year] > 1 else "%Y")
        identifier = key if len(periods) == 1 else f"{key}-{suffix}"
        payload = np.zeros_like(days)
        payload[span] = days[span]
        raw = gzip.compress(payload.tobytes(), compresslevel=6, mtime=0)
        digest = storage.digest(raw)
        site = Site(
            id=identifier,
            station=key,
            name=name,
            **pos.model_dump(),
            file=f"{identifier}.{digest}.bin",
            bytes=len(raw),
            sha256=digest,
            sourceSha256=row["sha256"],
        )
        stats.update(
            id=identifier,
            strictDays=int(np.sum(selected & (payload < obs.PROVISIONAL).all(axis=1))),
        )
        storage.replace(output / site.file, raw)
        sites.append(site.model_dump(mode="json", by_alias=True))
    return result | {"exclusion": None if sites else "no comparable period"}, sites


def qualify(
    inventory: Location,
    groups: Location,
    metadata: Location,
    output: Location,
    *,
    smoke_only: bool = False,
) -> None:
    target = destination(output)
    if target.exists():
        raise ValueError("Choose a fresh qualification directory")
    verified = report.collect(inventory, groups, smoke_only=smoke_only)
    ids = [row["id"] for group in verified["groups"] for row in group["stations"]]
    codes = {g["code"] for g in verified["groups"]}
    if codes != set(source.SMOKE) and codes != source.BASELINE:
        raise ValueError("Unreviewed group set. Check the geographic and clock coverage.")
    if metadata.is_file():
        histories = _reviewed(metadata, ids, codes)
    else:
        histories = _histories(metadata, ids)
        # Rebuild the portable input from the two reviewed publisher files.
        records = {key: histories.get(key) for key in sorted(ids)}
        storage.replace(target / "positions.json", REVIEWED.dump_json(records, by_alias=True))
    sites = []
    areas = {}
    excluded = {}
    for group in verified["groups"]:
        details = []
        for row in group["stations"]:
            evidence, candidates = _screen(group, row, histories, groups, target)
            if reason := evidence["exclusion"]:
                excluded[row["id"]] = reason
            sites.extend(candidates)
            details.append(evidence)
        code = group["code"]
        raw = storage.pretty(details)
        storage.replace(target / "evidence" / f"{code}.json", raw)
        areas[code] = {
            "evidenceSha256": storage.digest(raw),
            "stations": len(details),
            "eligible": sum(not d["exclusion"] for d in details),
        }
    retrieved = max(
        datetime.fromisoformat(item["retrieved"])
        for group in verified["groups"]
        for item in group["sources"]
    )
    result = {
        "version": 1,
        "retrieved": retrieved.astimezone(UTC).date().isoformat(),
        "scope": "smoke" if codes == set(source.SMOKE) else "national",
        "edition": f"{obs.START.year}-{LAST.year}",
        "grid": GRID,
        "inventorySha256": verified["groups"][0]["inventory"],
        "metadataSha256": METADATA,
        "groups": areas,
        "stationCount": len(ids),
        "exclusions": Counter(excluded.values()),
        "excluded": excluded,
        "sites": sites,
        "daytimeBytes": sum(s["bytes"] for s in sites),
        "snapshotBytes": verified["snapshotBytes"],
        "rollover": verified["rollover"],
    }
    storage.replace(target / "report.json", storage.pretty(verified))
    storage.replace(target / "qualification.json", storage.pretty(result))


if __name__ == "__main__":
    typer.run(qualify)
