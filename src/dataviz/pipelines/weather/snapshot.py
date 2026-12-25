"""Reassemble selected daytime grids from independently hashed annual files."""

import base64
import gzip
import json
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from dataclasses import dataclass
from datetime import date
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated, Literal, Self

import typer
from pydantic import Field, NonNegativeInt, PositiveInt, TypeAdapter

from dataviz import storage
from dataviz.pipelines.weather.contract import (
    BASELINE,
    END,
    GRID,
    SLOTS_PER_DAY,
    START,
    Contract,
    Digest,
    Site,
    StationId,
    check_dates,
    check_grid,
    read_grid,
)

ACTIVE = Path("data/weather/snapshot")
YEARS = range(START.year, END.year)
Location = Annotated[Path, typer.Option()]
type Reason = Literal["FU unverified", "no comparable period", "missing metadata"]
type Loaded = tuple[str, bytes, dict[str, StationAsset]]


@dataclass(frozen=True)
class StationAsset:
    payload: bytes
    days: str

    @classmethod
    def from_grid(cls, payload: bytes, grid: bytes) -> Self:
        """Index complete local days while the validated grid is still in memory."""
        days = len(grid) // SLOTS_PER_DAY
        bits = bytearray((days + 7) // 8)
        for day in range(days):
            start = day * SLOTS_PER_DAY
            if grid.find(b"\0", start, start + SLOTS_PER_DAY) < 0:
                bits[day // 8] |= 1 << (day % 8)
        return cls(payload, base64.b64encode(bits).decode())


class Receipt(Contract):
    id: str = Field(pattern=r"^[a-f0-9-]{36}$")
    sha256: Digest


class AnnualFile(Contract):
    """One local year of station-major, chronological rows in ascending site-ID order."""

    year: int
    sha256: Digest
    size: PositiveInt = Field(alias="bytes")

    @property
    def path(self) -> Path:
        return Path(f"{self.year}.{self.sha256}.gz")


class Area(Contract):
    stations: PositiveInt
    eligible: NonNegativeInt
    evidence: Digest = Field(alias="evidenceSha256")
    exclusions: dict[Reason, PositiveInt]
    sources: list[Receipt] = Field(min_length=1)


class Excluded(Contract):
    station: StationId
    name: str = Field(min_length=1)
    exclusion: Reason


class Position(Contract):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    altitude: float
    distance: PositiveInt = Field(alias="distanceMetres")
    days: PositiveInt = Field(alias="completeDays")


class Manifest(Contract):
    """Daily local grids, 90 six-minute interval ends from 09:06 through 18:00.

    One unsigned byte per interval. Unknown is 0. Dry and wet are 1 and 2 for
    quality flags 0 and 1, or 3 and 4 for flag 9. Missing values retain their slot.
    Each annual file is gzip compressed and concatenates one row per site,
    ordered by site ID. Within a site, days and intervals run chronologically.
    """

    version: Literal[1]
    scope: Literal["national"]
    edition: Literal["2006-2025"]
    retrieved: date
    grid: dict[str, int | str] = Field(json_schema_extra={"const": GRID})
    inventory: Digest = Field(alias="inventorySha256")
    metadata: dict[str, Digest] = Field(alias="metadataSha256", min_length=1)
    years: list[AnnualFile]
    groups: dict[str, Area]
    stations: PositiveInt = Field(alias="stationCount")
    excluded: list[Excluded]
    sites: list[Site] = Field(min_length=1)
    positions: dict[str, list[Position]] = Field(alias="observationPositions")


def _code(station: str) -> str:
    return station[:3] if station.startswith(("97", "98")) else station[:2]


def _grouped(sites: list[Site]) -> dict[str, list[Site]]:
    result: dict[str, list[Site]] = defaultdict(list)
    for site in sorted(sites, key=lambda s: s.id):
        code = _code(site.station)
        if (
            code not in BASELINE
            or code.startswith(("97", "98"))
            or not START <= site.start <= site.end < END
            or site.id
            not in {
                site.station,
                f"{site.station}-{site.start:%Y}",
                f"{site.station}-{site.start:%Y%m%d}",
            }
            or site.file != f"{site.id}.{site.sha256}.bin"
        ):
            raise ValueError("Invalid site identity, clock or dates")
        result[code].append(site)
    return result


def _check(doc: Manifest, grouped: dict[str, list[Site]]) -> None:
    if [item.year for item in doc.years] != list(YEARS):
        raise ValueError("Expected one weather file per year in chronological order")
    sources = [item.id for group in doc.groups.values() for item in group.sources]
    omitted = {entry.station for entry in doc.excluded}
    retained = {site.station for site in doc.sites}
    ids = {site.id for site in doc.sites}
    if (
        doc.grid != GRID
        or doc.groups.keys() != BASELINE
        or len(sources) != len(set(sources))
        or len(omitted) != len(doc.excluded)
        or omitted & retained
        or doc.stations != len(omitted | retained)
        or doc.stations != sum(group.stations for group in doc.groups.values())
        or len(ids) != len(doc.sites)
        or not doc.positions.keys() <= ids
    ):
        raise ValueError("Inconsistent national weather census")
    exclusions: dict[str, Counter[str]] = defaultdict(Counter)
    for entry in doc.excluded:
        exclusions[_code(entry.station)][entry.exclusion] += 1
    for code, area in doc.groups.items():
        counts = exclusions[code]
        if (
            area.exclusions != counts
            or area.eligible != len({site.station for site in grouped.get(code, [])})
            or area.stations != area.eligible + counts.total()
        ):
            raise ValueError("Incomplete weather group")


def _span(year: int) -> slice:
    start = (date(year, 1, 1) - START).days * SLOTS_PER_DAY
    end = (date(year + 1, 1, 1) - START).days * SLOTS_PER_DAY
    return slice(start, end)


def _compress(site: Site, grid: bytes) -> tuple[str, StationAsset]:
    check_grid(grid, (END - START).days * SLOTS_PER_DAY)
    check_dates(site, grid)
    payload = gzip.compress(grid, compresslevel=6, mtime=0)
    if len(payload) != site.size or storage.digest(payload) != site.sha256:
        raise ValueError("Reassembled weather grid differs from the qualified site")
    return site.file, StationAsset.from_grid(payload, grid)


def _read(folder: Path, raw: bytes) -> Loaded:
    doc = Manifest.model_validate_json(raw)
    _check(doc, _grouped(doc.sites))
    # Read one site across all years at a time. Bound the number of grids awaiting gzip.
    with ExitStack() as stack:
        streams = []
        for annual in doc.years:
            data = storage.read(folder / annual.path)
            if len(data) != annual.size or storage.digest(data) != annual.sha256:
                raise ValueError("Weather annual file digest mismatch")
            stream = stack.enter_context(gzip.GzipFile(fileobj=BytesIO(data), mode="rb"))
            span = _span(annual.year)
            streams.append((stream, span.stop - span.start))
        sites = sorted(doc.sites, key=lambda site: site.id)
        grids = (b"".join(stream.read(width) for stream, width in streams) for _ in sites)
        with ThreadPoolExecutor(max_workers=4) as pool:
            files = dict(pool.map(_compress, sites, grids, buffersize=8))
        if any(stream.read(1) for stream, _ in streams):
            raise ValueError("Unexpected trailing weather observations")
    return doc.edition, raw, files


def verify(root: Path) -> Loaded:
    return _read(root, storage.read(root / "manifest.json"))


def reference(raw: bytes) -> dict:
    digest = storage.digest(raw)
    return {
        "edition": Manifest.model_validate_json(raw).edition,
        "manifest": str(ACTIVE / f"{digest}.json"),
        "sha256": digest,
    }


def load() -> Loaded:
    selected = storage.selection()["active"]["weather"]
    digest = TypeAdapter(Digest).validate_python(selected["sha256"])
    raw = storage.read(ACTIVE / f"{digest}.json")
    if selected != reference(raw):
        raise ValueError("Weather selection does not match the manifest")
    return _read(ACTIVE, raw)


def _write_years(root: Path, folder: Path, sites: list[Site]) -> list[dict]:
    buffers = {year: BytesIO() for year in YEARS}
    with ExitStack() as stack:
        streams = []
        for year, buffer in buffers.items():
            writer = gzip.GzipFile(fileobj=buffer, mode="wb", compresslevel=6, mtime=0)
            streams.append((stack.enter_context(writer), _span(year)))
        for site in sorted(sites, key=lambda site: site.id):
            grid = read_grid(root, site)
            for stream, span in streams:
                stream.write(grid[span])
    result = []
    for year, buffer in buffers.items():
        raw = buffer.getvalue()
        annual = AnnualFile(year=year, sha256=storage.digest(raw), bytes=len(raw))
        (folder / annual.path).write_bytes(raw)
        result.append(annual.model_dump(by_alias=True))
    return result


def _evidence(folder: Path, code: str, area: dict, doc: dict) -> list:
    raw = storage.read(folder / "evidence" / f"{code}.json")
    group = json.loads(storage.read(folder.parent / "groups" / f"{code}.json"))
    rows = json.loads(raw)
    if (
        storage.digest(raw) != area["evidenceSha256"]
        or group["inventory"] != doc["inventorySha256"]
        or group["code"] != code
        or [s["station"] for s in rows] != [s["id"] for s in group["stations"]]
    ):
        raise ValueError("Mismatched weather evidence")
    area["sources"] = [{"id": s["id"], "sha256": s["sha256"]} for s in group["sources"]]
    for row, station in zip(rows, group["stations"], strict=True):
        row["sourceSha256"] = station["sha256"]
    return rows


def _locations(rows: list, sites: list[Site]) -> dict:
    by_id = {s.id: s for s in sites}
    positions = {}
    for row in rows:
        for period in row["periods"]:
            if "id" not in period:
                continue
            site = by_id.pop(period["id"])
            actual = site.model_dump(mode="json", by_alias=True)
            if (
                site.station != row["station"]
                or site.name != row["name"]
                or site.source != row["sourceSha256"]
                or any(
                    actual[key] != period[key]
                    for key in ("start", "end", "latitude", "longitude", "altitude")
                )
            ):
                raise ValueError("Site differs from qualified location")
            if mismatches := [p for p in period["observationPositions"] if p["distanceMetres"]]:
                positions[site.id] = mismatches
    if by_id:
        raise ValueError("Missing position evidence")
    return positions


def _build(qualified: Path, folder: Path) -> None:
    doc = json.loads(storage.read(qualified / "qualification.json"))
    inventory = storage.read(qualified.parent / "inventory.json")
    if (
        doc["scope"] != "national"
        or doc["groups"].keys() != BASELINE
        or doc["inventorySha256"] != storage.digest(inventory)
    ):
        raise ValueError("Expected a complete national qualification")
    sources: dict[str, list[str]] = defaultdict(list)
    for item in json.loads(inventory)["resources"]:
        sources[item["code"]].append(item["id"])
    roster = TypeAdapter(list[Site]).validate_json(json.dumps(doc["sites"]))
    grouped = _grouped(roster)
    excluded = []
    positions = {}
    for code, area in doc["groups"].items():
        rows = _evidence(qualified, code, area, doc)
        if [item["id"] for item in area["sources"]] != sources[code]:
            raise ValueError("Group resources differ from national inventory")
        sites = grouped.get(code, [])
        positions.update(_locations(rows, sites))
        counts = Counter()
        for row in rows:
            if reason := row["exclusion"]:
                counts[reason] += 1
                excluded.append({k: row[k] for k in ("station", "name", "exclusion")})
        area["exclusions"] = dict(counts)
    if doc["excluded"] != {x["station"]: x["exclusion"] for x in excluded}:
        raise ValueError("Exclusions differ from station evidence")
    doc["excluded"] = excluded
    doc["observationPositions"] = positions
    doc["years"] = _write_years(qualified, folder, roster)
    manifest = {k: v for k, v in doc.items() if k not in {"daytimeBytes", "exclusions"}}
    payload = json.dumps(manifest, separators=(",", ":"), ensure_ascii=False, sort_keys=True)
    (folder / "manifest.json").write_text(payload + "\n", encoding="utf-8")


def _summary(raw: bytes) -> dict:
    doc = Manifest.model_validate_json(raw)
    active = storage.selection()["active"].get("weather")
    old = Manifest.model_validate_json(load()[1]) if active else None
    years = {item.year: item for item in doc.years}
    sources = {r.id: r.sha256 for g in doc.groups.values() for r in g.sources}
    sites = {s.id for s in doc.sites}
    previous = {s.id for s in old.sites} if old else set()
    previous_years = {item.year: item for item in old.years} if old else {}
    changed = [year for year, item in years.items() if previous_years.get(year) != item]
    prior = {r.id: r.sha256 for g in old.groups.values() for r in g.sources} if old else {}
    return {
        "edition": doc.edition,
        "previous": active["sha256"] if active else None,
        "sha256": storage.digest(raw),
        "bytes": len(raw) + sum(item.size for item in doc.years),
        "sites": len(sites),
        "changedYears": changed,
        "changedBytes": sum(years[year].size for year in changed),
        "changedSources": sum(
            sources.get(k) != prior.get(k) for k in sources.keys() | prior.keys()
        ),
        "addedSites": len(sites - previous),
        "removedSites": len(previous - sites),
    }


app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)


@app.command()
def pack(qualified: Location, output: Location) -> None:
    storage.candidate_path(output)
    if output.exists():
        raise ValueError("Choose a fresh weather candidate directory")
    output.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp)
        _build(qualified, stage)
        _, raw, _ = verify(stage)
        summary = _summary(raw)
        stage.rename(output)
    typer.echo(json.dumps(summary))


@app.command()
def promote(
    candidate: Location,
    expected: Annotated[str, typer.Option()],
    previous: Annotated[str, typer.Option()],
) -> None:
    storage.candidate_path(candidate)
    with storage.promotion_lock():
        index = storage.selection()
        _, raw, _ = verify(candidate)
        if storage.digest(raw) != expected or storage.digest(load()[1]) != previous:
            raise ValueError("Snapshot changed since review")
        doc = Manifest.model_validate_json(raw)
        for annual in doc.years:
            path = annual.path
            if not (ACTIVE / path).exists():
                storage.replace(ACTIVE / path, storage.read(candidate / path))
        entry = reference(raw)
        path = Path(entry["manifest"])
        storage.replace(path, raw)
        _read(ACTIVE, storage.read(path))
        index["active"]["weather"] = entry
        storage.replace(storage.INDEX, storage.pretty(index))


if __name__ == "__main__":
    app()
