"""Reproduce the dated Brittany sites from the locked UTC grids and station histories."""

import gzip
import json
import uuid
from datetime import date, timedelta
from hashlib import file_digest
from io import BytesIO
from pathlib import Path
from typing import Annotated, Literal

import duckdb
import numpy as np
from pydantic import BaseModel, ConfigDict, Field, JsonValue

from dataviz import storage
from dataviz.pipelines.weather import batch, evidence
from dataviz.pipelines.weather import observations as obs

STUDY = Path("data/weather/study")
GRID: dict[str, JsonValue] = {
    "timezone": obs.PARIS.key,
    "stamp": "end",
    "stepMinutes": 6,
    "firstEnd": "09:06",
    "lastEnd": "18:00",
    "slotsPerDay": 90,
    "days": obs.DAYS,
    "codec": "gzip-uint8",
}
BYTE_LIMIT = 150_000


class Contract(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False, extra="forbid")


type ResourceId = uuid.UUID


class Resource(Contract):
    id: ResourceId
    sha256: evidence.Digest


class Sources(Contract):
    metadata: Resource
    observations: dict[Literal["22", "29"], Annotated[list[Resource], Field(min_length=1)]]


class Site(Contract):
    id: str
    station: evidence.StationId
    name: str = Field(min_length=1)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    altitude: int
    start: date
    end: date
    file: str
    size: int = Field(alias="bytes", gt=0, lt=BYTE_LIMIT)
    sha256: evidence.Digest
    source: evidence.Digest = Field(alias="sourceSha256")

    @property
    def span(self) -> slice:
        return slice((self.start - obs.START).days, (self.end - obs.START).days + 1)


class Manifest(Contract):
    version: Literal[1]
    edition: Literal["2006-2025"]
    retrieved: date
    grid: dict[str, int | str] = Field(json_schema_extra={"const": GRID})
    sources: Sources
    sites: list[Site] = Field(min_length=1)


def manifest(root: Path) -> Manifest:
    study = Manifest.model_validate_json(storage.read(root / "manifest.json"))
    if study.grid != GRID or set(study.sources.observations) != {
        s.station[:2] for s in study.sites
    }:
        raise ValueError("Unexpected grid or station groups")
    periods: dict[str, list[Site]] = {}
    seen = set()
    for site in study.sites:
        if (
            not obs.START <= site.start <= site.end < obs.END
            or site.id not in {site.station, f"{site.station}-{site.start.year}"}
            or site.file != f"{site.id}.{site.sha256}.bin"
            or site.id in seen
        ):
            raise ValueError("Invalid site or path")
        seen.add(site.id)
        previous = periods.setdefault(site.station, [])
        if any(
            old.source != site.source or (site.start <= old.end and old.start <= site.end)
            for old in previous
        ):
            raise ValueError("Conflicting periods for one station")
        previous.append(site)
    return study


def read_days(root: Path, site: Site) -> np.ndarray:
    payload = storage.read(root / site.file)
    if len(payload) != site.size or storage.digest(payload) != site.sha256:
        raise ValueError("Site digest mismatch")
    with gzip.GzipFile(fileobj=BytesIO(payload)) as stream:
        values = np.frombuffer(stream.read(obs.DAYTIME.size + 1), dtype=np.uint8)
    if values.size != obs.DAYTIME.size or values.max() > batch.MAX_STATUS:
        raise ValueError("Unexpected daytime grid")
    days = values.reshape(obs.DAYTIME.shape)
    if days[: site.span.start].any() or days[site.span.stop :].any():
        raise ValueError("Reading outside site dates")
    return days


def _check_positions(study: Manifest, metadata: Path) -> None:
    with metadata.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != study.sources.metadata.sha256:
            raise ValueError("Station history digest mismatch")
    # Read only position columns. The archive includes much larger equipment histories.
    with duckdb.connect() as db:
        records = db.execute(
            """
            SELECT id, positions FROM read_json(?, format='array', columns={
                id:'VARCHAR', positions:'STRUCT(latitude DOUBLE, longitude DOUBLE,
                altitude INTEGER, dateDebut VARCHAR, dateFin VARCHAR)[]'
            }) WHERE id IN (SELECT unnest(?))
            """,
            [str(metadata.resolve()), [s.station for s in study.sites]],
        ).fetchall()
    expected = [
        (s.station, s.latitude, s.longitude, s.altitude, s.start, s.end) for s in study.sites
    ]
    positions = []
    last = obs.END - timedelta(days=1)
    for station, history in records:
        for entry in history:
            start = max(obs.START, date.fromisoformat(entry["dateDebut"][:10]))
            end = min(last, date.fromisoformat(entry["dateFin"][:10] or last.isoformat()))
            if start <= end:
                positions.append(
                    (station, entry["latitude"], entry["longitude"], entry["altitude"], start, end)
                )
    if sorted(positions) != sorted(expected):
        raise ValueError("Dated positions disagree with station history")


def _stations(groups: Path, study: Manifest) -> dict[str, dict]:
    records = {}
    for code, resources in study.sources.observations.items():
        group = json.loads(storage.read(groups / f"{code}.json"))
        if group["basis"] != "UTC" or group["grid"] != batch.GRID or group["code"] != code:
            raise ValueError("Observation grid differs from the UTC source")
        if [{"id": row["id"], "sha256": row["sha256"]} for row in group["sources"]] != [
            item.model_dump(mode="json") for item in resources
        ]:
            raise ValueError("Observation sources disagree")
        for row in group["stations"]:
            if not row["id"].startswith(code) or row["id"] in records:
                raise ValueError("Duplicate station or incorrect group")
            records[row["id"]] = row
    return records


def reproduce(groups: Path, metadata: Path, output: Path) -> None:
    study = manifest(STUDY)
    _check_positions(study, metadata)
    stations = _stations(groups, study)
    for site in study.sites:
        station = stations.get(site.station)
        if station is None or station["sha256"] != site.source:
            raise ValueError("Station receipt differs from the locked edition")
        path = groups / f"{site.station[:2]}-{site.station}.bin"
        grid = batch.decode(path, station)
        days = np.zeros(obs.DAYTIME.shape, dtype=np.uint8)
        days[site.span] = grid[obs.DAYTIME[site.span]]
        packed = gzip.compress(days.tobytes(), compresslevel=6, mtime=0)
        if storage.digest(packed) != site.sha256 or len(packed) != site.size:
            raise ValueError("Rebuilt station differs from the locked edition")
        storage.replace(output / site.file, packed)
    storage.replace(output / "manifest.json", storage.read(STUDY / "manifest.json"))
