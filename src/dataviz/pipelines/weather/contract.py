"""Publication contract for six-minute readings at a dated station location."""

import gzip
from datetime import date
from io import BytesIO
from typing import TYPE_CHECKING, Annotated

from pydantic import BaseModel, ConfigDict, Field, JsonValue

from dataviz import storage

if TYPE_CHECKING:
    from pathlib import Path

# Catalogue reviewed on 23 December 2026. A disappearing territory needs explicit
# investigation. Additional areas are processed and listed for review.
BASELINE = frozenset(f"{code:02d}" for code in (*range(1, 96), *range(971, 976), *range(984, 989)))
START = date(2006, 1, 1)
END = date(2026, 1, 1)
SLOTS_PER_DAY = 90
type StationId = Annotated[str, Field(pattern=r"^[0-9]{8}$")]
type Digest = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]

GRID: dict[str, JsonValue] = {
    "timezone": "Europe/Paris",
    "stamp": "end",
    "stepMinutes": 6,
    "firstEnd": "09:06",
    "lastEnd": "18:00",
    "slotsPerDay": SLOTS_PER_DAY,
    "days": (END - START).days,
    "codec": "gzip-uint8",
}
BYTE_LIMIT = 150_000


class Contract(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False, extra="forbid")


class Site(Contract):
    id: str
    station: StationId
    name: str = Field(min_length=1)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    altitude: int
    start: date
    end: date
    file: str
    size: int = Field(alias="bytes", gt=0, lt=BYTE_LIMIT)
    sha256: Digest
    source: Digest = Field(alias="sourceSha256")

    @property
    def span(self) -> slice:
        return slice((self.start - START).days, (self.end - START).days + 1)


def decode(raw: bytes, size: int) -> bytes:
    with gzip.GzipFile(fileobj=BytesIO(raw)) as stream:
        values = stream.read(size + 1)
    check_grid(values, size)
    return values


def check_grid(values: bytes, size: int) -> None:
    if len(values) != size or values.translate(None, b"\0\1\2\3\4"):
        raise ValueError("Unexpected daytime grid size or status")


def check_dates(site: Site, grid: bytes | bytearray) -> None:
    if grid[: site.span.start * SLOTS_PER_DAY].strip(b"\0") or grid[
        site.span.stop * SLOTS_PER_DAY :
    ].strip(b"\0"):
        raise ValueError("Reading outside site dates")


def decode_site(payload: bytes, site: Site) -> bytes:
    if len(payload) != site.size or storage.digest(payload) != site.sha256:
        raise ValueError("Site digest mismatch")
    values = decode(payload, (END - START).days * SLOTS_PER_DAY)
    check_dates(site, values)
    return values


def read_grid(root: Path, site: Site) -> bytes:
    return decode_site(storage.read(root / site.file), site)
