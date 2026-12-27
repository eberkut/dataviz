"""The fixed monthly panel and the selected devices, usable without DuckDB."""

from datetime import date
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, PositiveFloat, PositiveInt, model_validator

from dataviz import storage

ACTIVE = Path("data/bytes")
EDITION = "2026-10"
PINS = {
    "2025-11.parquet": (59093, "e97147013ed967a6877d512fa523ff5d85fe5f4061b1b2724693c807b0423300"),
    "2025-12.parquet": (58523, "fe69bb881762cae0a0374287bb2c2f2db89dd5bc01c5308dcfd2d50e5e063797"),
    "2026-01.parquet": (59001, "4d34ee7e2b649e54254f03e805934dd58ac7c56fca79d1c0c2b45d12e8f2a6d8"),
    "2026-02.parquet": (58699, "4f39d4a5267969ec1248c56de5e9ba64d5874b7e07a688a8a918bb141123a09d"),
    "2026-03.parquet": (58804, "e6908a5a061f3cd4378cafe2a3b14ac877a71c42783a9953101a7fd9a584e1bf"),
    "2026-04.parquet": (58621, "11a460cb1f66e15ad1bc13a7ceed5abad0e3f27c8822f4a1d2c60a4f5da4faab"),
    "2026-05.parquet": (60016, "0c6cae4e508e9818d54d1ee3bfe47c530ee97b1d396b010abe0795cc9cc064d9"),
    "2026-06.parquet": (59350, "4cb992a6373ddb15ba9456bfd886371f3b7a221dc4fc71672ba3ceed3c639fcd"),
    "2026-07.parquet": (59095, "9f716ed5ed075cb381ddf8d262c40429a4462e864e28219b0998da54066c3b07"),
    "2026-08.parquet": (59077, "44ec2b91f7941df5724b4f1d4e6419c1c3a21f818470df5b6b1bebae1ceb314f"),
    "2026-09.parquet": (58933, "db1315cc49210abd2e0a03d4f9f8b112154339cdea5916822b236c43e4926e0c"),
    "2026-10.parquet": (58707, "1049304951ed673872c06eb93f930fd3297a4f559bf647ed6d4070592b04189f"),
}
MONTHS = 12
FAMILIES = {
    "lto": (
        "lto1",
        "lto2",
        "lto3",
        "lto4",
        "lto5",
        "lto6",
        "lto7",
        "lto8",
        "lto9",
        "lto10la",
        "lto10pa",
    ),
    "ibm": ("ja1", "e05", "e06", "e07"),
    "hdd": ("x10", "exosm"),
    "ssd": ("pm1633a", "pm1643"),
}
ORDER = [(family, key) for family, keys in FAMILIES.items() for key in keys]
DEFAULT_FLOOR = 10_000

type Code = Annotated[str, Field(pattern="^[A-Z]{2}$")]
type Observation = Annotated[
    tuple[PositiveInt, PositiveInt, PositiveInt],
    Field(description="Test count, median download in bit/s and median minimum round trip in µs."),
]
type Series = Annotated[
    list[Observation | None],
    Field(
        min_length=MONTHS,
        max_length=MONTHS,
        description="November 2025 to October 2026. A null is a missing month.",
    ),
]


class Device(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    id: str = Field(pattern="^[a-z0-9]+$")
    name: str = Field(pattern=r"^[a-zA-Z0-9 -]+$")
    family: Literal["lto", "ibm", "hdd", "ssd"]
    gb: PositiveInt
    rate: PositiveInt = Field(description="Maximum native or sequential rate in MB/s.")
    length: PositiveInt | None = Field(None, description="Tape length in metres.")
    thickness: PositiveFloat | None = Field(None, description="Tape thickness in µm.")
    tracks: PositiveInt | None = None
    load: PositiveInt | None = Field(None, description="Nominal load time in seconds.")
    position: PositiveInt | None = Field(None, description="Average positioning time in seconds.")
    standby: PositiveInt | None = Field(None, description="Typical standby to ready in seconds.")


class Bytes(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    edition: Literal["2026-10"]
    hardware: list[Device] = Field(min_length=len(ORDER), max_length=len(ORDER))
    places: dict[Code, Series] = Field(min_length=1)

    @model_validator(mode="after")
    def check(self) -> Self:
        if [(d.family, d.id) for d in self.hardware] != ORDER:
            raise ValueError("Unexpected device family or order")
        for d in self.hardware:
            if (
                (d.id in FAMILIES["lto"][4:] and not (d.length and d.thickness and d.tracks))
                or (d.id in {"lto10la", "lto10pa"} and not (d.load and d.position))
                or (d.id == "exosm" and not d.standby)
            ):
                raise ValueError(f"Incomplete specification for {d.id}")
        for code in ("FR", "GB"):
            if code not in self.places or any(
                not row or row[0] < DEFAULT_FLOOR for row in self.places[code]
            ):
                raise ValueError(f"Insufficient coverage for {code}")
        return self

    def encode(self) -> bytes:
        return (self.model_dump_json(exclude_none=True) + "\n").encode()


class Reference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    url: str = Field(pattern="^https://")
    reference: str = Field(min_length=1)


class Specification(Device):
    sources: list[str] = Field(min_length=1)


class Catalogue(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    accessed: date
    sources: dict[str, Reference]
    devices: list[Specification]

    def hardware(self) -> list[Device]:
        if any(key not in self.sources for d in self.devices for key in d.sources):
            raise ValueError("Check device source references")
        return [Device.model_validate(d.model_dump(exclude={"sources"})) for d in self.devices]


def hardware() -> list[Device]:
    return Catalogue.model_validate_json(storage.read(ACTIVE / "hardware.json")).hardware()


def url(filename: str) -> str:
    start = date.fromisoformat(filename.removesuffix(".parquet") + "-01")
    end = start.replace(year=start.year + start.month // 12, month=start.month % 12 + 1)
    return (
        "https://storage.googleapis.com/mlab-sandbox-iqb-us-central1/cache/v1/"
        f"{start:%Y%m%d}T000000Z/{end:%Y%m%d}T000000Z/downloads_by_country/data.parquet"
    )


def manifest(raw: bytes) -> bytes:
    table = storage.read(ACTIVE / "hardware.json")
    return storage.pretty(
        {
            "schemaVersion": 1,
            "edition": EDITION,
            "path": "bytes.json",
            "sha256": storage.digest(raw),
            "bytes": len(raw),
            "hardware": {
                "path": "hardware.json",
                "sha256": storage.digest(table),
                "bytes": len(table),
            },
            "publisher": "Measurement Lab",
            "terms": "https://www.measurementlab.net/data/monthly-stats/",
            "retrieved": "2026-12-27",
            "sources": {
                name: {"url": url(name), "bytes": size, "sha256": digest}
                for name, (size, digest) in PINS.items()
            },
        }
    )


def load() -> tuple[str, bytes]:
    path = ACTIVE / "manifest.json"
    info = storage.read(path)
    expected = {"edition": EDITION, "manifest": str(path), "sha256": storage.digest(info)}
    if storage.selection()["active"].get("bytes") != expected:
        raise ValueError("Invalid bytes edition reference")
    raw = storage.read(ACTIVE / "bytes.json")
    data = Bytes.model_validate_json(raw)
    if manifest(raw) != info or data.hardware != hardware() or data.encode() != raw:
        raise ValueError("Bytes payload or provenance mismatch")
    return EDITION, raw
