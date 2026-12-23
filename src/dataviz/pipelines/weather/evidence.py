"""Cross-check each reducer's input census against the emitted station files."""

from itertools import pairwise
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, NonNegativeInt, PositiveInt

from dataviz.pipelines.weather import batch, source
from dataviz.pipelines.weather import observations as obs

type StationId = Annotated[str, Field(pattern=r"^[0-9]{8}$")]
type Digest = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
type Slot = Annotated[int, Field(ge=0, lt=obs.SLOTS)]
type Location = tuple[
    Annotated[str, Field(min_length=1)],
    Annotated[float, Field(ge=-90, le=90)],
    Annotated[float, Field(ge=-180, le=180)],
    float,
    Slot,
    Slot,
]


class Evidence(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False, extra="allow")


class Receipt(Evidence):
    id: str
    sha256: Digest
    bytes: PositiveInt
    retrieved: AwareDatetime
    etag: str | None
    last_modified: str | None = Field(alias="lastModified")
    binding: Literal["etag", "unverified"]
    rows: PositiveInt
    in_scope_rows: NonNegativeInt = Field(alias="inScopeRows")
    usable_rows: NonNegativeInt = Field(alias="usableRows")
    station_ids: list[StationId] = Field(alias="stationIds")
    exclusion: Literal["no rows in edition"] | None


class RepeatedYear(Evidence):
    year: Annotated[int, Field(ge=obs.START.year, lt=obs.END.year)]
    duplicates: NonNegativeInt
    conflicts: NonNegativeInt
    conflicting_records: NonNegativeInt = Field(alias="conflictingRecords")
    discarded: NonNegativeInt


class Station(Evidence):
    id: StationId
    location_changes: dict[str, list[Slot]] = Field(alias="locationChanges")
    locations: list[Location] = Field(min_length=1)
    first_slot: Slot = Field(alias="firstSlot")
    last_slot: Slot = Field(alias="lastSlot")
    duplicates: NonNegativeInt
    conflicts: NonNegativeInt
    repeated: list[RepeatedYear]


class Census(Evidence):
    count: PositiveInt
    sha256: Digest


class Group(Evidence):
    census: Census
    sources: list[Receipt] = Field(min_length=1)
    stations: list[Station]
    seconds: float = Field(gt=0)
    peak_rss_kib: PositiveInt = Field(alias="peakRSSKiB")
    sampled_peak_scratch_bytes: NonNegativeInt = Field(alias="sampledPeakScratchBytes")


def _verify_repeats(station: dict) -> None:
    duplicates = conflicts = 0
    previous = obs.START.year - 1
    for event in station["repeated"]:
        count = event["conflictingRecords"]
        if (
            event["year"] <= previous
            or not (event["duplicates"] or event["conflicts"])
            or bool(count) != bool(event["conflicts"])
            or count < 2 * event["conflicts"]
            or event["discarded"] > event["duplicates"] + count
        ):
            raise ValueError("Invalid repeated readings")
        previous = event["year"]
        duplicates += event["duplicates"]
        conflicts += event["conflicts"]
    if duplicates != station["duplicates"] or conflicts != station["conflicts"]:
        raise ValueError("Repeated readings disagree with station totals")


def _verify_totals(stations: list[dict], record: dict, item: dict) -> tuple[int, int]:
    """Compare pre-deduplication counts with monthly counts verified against station grids."""
    low, high = map(int, record["period"].split("-"))
    start = max(0, low - obs.START.year) * 12
    stop = max(0, high + 1 - obs.START.year) * 12
    ids = set(item["stationIds"])
    known = 0
    discarded = unusable = events = 0
    for station in stations:
        count = int(sum(station["knownByMonth"][start:stop]))
        if count and station["id"] not in ids:
            raise ValueError("Station missing from source period")
        known += count
        for repeated in station["repeated"]:
            if low <= repeated["year"] <= high:
                if station["id"] not in ids:
                    raise ValueError("Repeated readings missing from source period")
                events += 1
                discarded += repeated["discarded"]
                unusable += (
                    repeated["duplicates"] + repeated["conflictingRecords"] - repeated["discarded"]
                )
    if (
        known + discarded != item["usableRows"]
        or unusable > item["inScopeRows"] - item["usableRows"]
    ):
        raise ValueError("Usable rows disagree with station grids")
    return known, events


def verify(group: dict, records: list[dict]) -> None:
    inputs = set()
    known = events = 0
    for record, item in zip(records, group["sources"], strict=True):
        ids = item["stationIds"]
        if (
            item["binding"] != source.binding(record, item)
            or ids != sorted(set(ids))
            or not len(ids) <= item["inScopeRows"] <= item["rows"]
            or item["usableRows"] > item["inScopeRows"]
            or bool(item["inScopeRows"]) != bool(ids)
            or bool(item["exclusion"]) == bool(ids)
        ):
            raise ValueError("Invalid source evidence")
        inputs.update(ids)
        count, repeats = _verify_totals(group["stations"], record, item)
        known += count
        events += repeats
    if inputs != {s["id"] for s in group["stations"]} or group["census"] != batch.census(inputs):
        raise ValueError("Station census mismatch")
    if known != sum(s["known"] for s in group["stations"]) or events != sum(
        len(s["repeated"]) for s in group["stations"]
    ):
        raise ValueError("Station coverage outside source periods")
    for station in group["stations"]:
        _verify_repeats(station)
        locations = station["locations"]
        if (
            station["locationChanges"] != obs.location_changes(locations)
            or min(row[4] for row in locations) != station["firstSlot"]
            or max(row[5] for row in locations) != station["lastSlot"]
            or any(a[5] > b[4] for a, b in pairwise(locations))
            or any(row[4] > row[5] for row in locations)
        ):
            raise ValueError("Station location bounds mismatch")
