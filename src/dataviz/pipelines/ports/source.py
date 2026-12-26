"""Extract complete port-years from Eurostat's paired quarterly tables."""

import gzip
import io
import json
import re
import ssl
from collections import Counter, defaultdict
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Annotated, Literal, Self

import httpx2
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from dataviz import storage
from dataviz.download import download

if TYPE_CHECKING:
    from pathlib import Path

FIRST = 2017
UK_LAST = 2019
HOLDOUT = "FI_0FI002"
MAX_FILE = 8_000_000
MAX_TABLE = 40_000_000
API = "https://ec.europa.eu/eurostat/api/dissemination"
HEADER = r"freq,par_mar,direct,cargo,loadstat,unit,rep_mar\TIME_PERIOD"
PORT = r"^[A-Z]{2}_[0-9][A-Z]{2}[A-Z0-9]{3}$"
RESIDUAL = re.compile(r"other (?:inland )?ports|offshore|confidential|unknown", re.IGNORECASE)
SERIES = (("IN", "TOTAL"), ("IN", "EMPTY"), ("OUT", "TOTAL"), ("OUT", "EMPTY"))
QUARTERS = 4
type Count = Annotated[int, Field(ge=0, le=10**9)]
type Quarter = Annotated[
    tuple[Count, Count, Count, Count],
    Field(
        description="TEU in order of inbound total, inbound empty, outbound total, outbound empty."
    ),
]
type Year = Annotated[
    list[Quarter],
    Field(min_length=QUARTERS, max_length=QUARTERS, description="Calendar quarters Q1 through Q4."),
]
type YearKey = Annotated[str, Field(pattern=r"^[0-9]{4}$")]
type Exclusion = Literal["missing", "flaggedOrInvalid", "emptyAboveTotal", "zeroAnnualTraffic"]
type Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class Port(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    code: str = Field(pattern=PORT)
    name: str = Field(min_length=1, max_length=150)
    years: dict[YearKey, Year] = Field(min_length=1)

    @model_validator(mode="after")
    def check(self) -> Self:
        if (
            self.name.strip() != self.name
            or not self.name.isprintable()
            or RESIDUAL.search(self.name)
        ):
            raise ValueError("Invalid statistical port label")
        if self.code.startswith("UK_") and int(max(self.years)) > UK_LAST:
            raise ValueError("Unexpected UK reporting after 2019")
        for rows in self.years.values():
            if reason := _invalid(rows):
                raise ValueError(f"Invalid annual traffic: {reason}")
        return self


class Ports(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    edition: str = Field(pattern=r"^2017-[0-9]{4}$")
    ports: list[Port] = Field(min_length=1)

    @property
    def through(self) -> int:
        return int(self.edition[-4:])

    @model_validator(mode="after")
    def check(self) -> Self:
        if [p.code for p in self.ports] != sorted({p.code for p in self.ports}):
            raise ValueError("Duplicate or unordered ports")
        years = {y for port in self.ports for y in port.years}
        if years != {str(y) for y in range(FIRST, self.through + 1)}:
            raise ValueError("Unexpected year coverage")
        return self


class Evidence(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    hashes: dict[str, Digest]
    updated: dict[YearKey, AwareDatetime]
    flags: dict[Annotated[str, Field(pattern=r"^[a-z]{1,8}$")], Annotated[int, Field(gt=0)]]
    excluded: dict[YearKey, dict[Exclusion, Annotated[int, Field(gt=0)]]]


def tables(through: int) -> range:
    if not FIRST <= through < datetime.now(UTC).year:
        raise ValueError("Select a completed year since 2017")
    return range(FIRST + 1, through + 2, 2)


def sources(through: int) -> dict[str, str]:
    urls = {}
    for year in tables(through):
        key = f"mar_go_qm_c{year}"
        urls[f"{key}.gz"] = f"{API}/sdmx/2.1/data/{key}?format=TSV&compressed=true"
        urls[f"labels{year}.json"] = (
            f"{API}/statistics/1.0/data/{key}?lang=en&unit=TEU&par_mar=TOTAL&cargo=TOTAL"
            f"&direct=IN&loadstat=TOTAL&time={year - 1}-Q1"
        )
    return urls


def acquire(folder: Path, through: int) -> None:
    urls = sources(through)
    if folder.absolute() != folder.resolve():
        raise ValueError("Unsafe archive directory")
    folder.mkdir(parents=True)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    with httpx2.Client(
        verify=context,
        headers={"User-Agent": "dataviz ports (https://github.com/eberkut/dataviz)"},
        timeout=httpx2.Timeout(90, connect=10),
        follow_redirects=False,
    ) as client:
        for name, url in urls.items():
            download(client, url, folder / name, MAX_FILE)


def _read(path: Path) -> bytes:
    if path.absolute() != path.resolve() or not path.is_file() or path.stat().st_size > MAX_FILE:
        raise ValueError(f"Unsafe or oversized input {path.name}")
    return path.read_bytes()


def _rows(raw: bytes, year: int, through: int) -> dict[str, dict[tuple[str, str], list[str]]]:
    with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:
        body = stream.read(MAX_TABLE + 1)
    if len(body) > MAX_TABLE:
        raise ValueError("Quarterly table exceeds byte budget")
    lines = io.StringIO(body.decode("utf-8-sig"))
    periods = [f"{y}-Q{q}" for y in (year - 1, year) for q in range(1, 5)]
    header = next(lines, "").split()
    required = QUARTERS if through < year else len(periods)
    if len(header) <= required or header != [HEADER, *periods][: len(header)]:
        raise ValueError("Unexpected Eurostat dimensions or quarter coverage")
    result: dict[str, dict[tuple[str, str], list[str]]] = defaultdict(dict)
    for row in lines:
        if not row.startswith("Q,TOTAL,"):
            continue
        key, *cells = row.rstrip("\r\n").split("\t")
        _, _, direction, cargo, load, unit, code = key.split(",")
        if (
            (cargo, unit) != ("TOTAL", "TEU")
            or (direction, load) not in SERIES
            or not re.fullmatch(PORT, code)
        ):
            continue
        if len(cells) != len(header) - 1 or (direction, load) in result[code]:
            raise ValueError("Duplicate or truncated Eurostat series")
        result[code][direction, load] = [cell.strip() for cell in cells[:required]]
    return result


def _invalid(rows: Year) -> Exclusion | None:
    if any(e > i or f > o for i, e, o, f in rows):
        return "emptyAboveTotal"
    if not any(row[0] for row in rows) or not any(row[2] for row in rows):
        return "zeroAnnualTraffic"
    return None


def _year(
    series: list[list[str]], start: int, excluded: Counter[Exclusion], flags: Counter[str]
) -> Year | None:
    cells = [values[start : start + QUARTERS] for values in series]
    # Count source flags even when a missing observation also rules out the year.
    flags.update(flag for row in cells for value in row for flag in value.split()[1:])
    if len(series) != len(SERIES) or any(v.startswith(":") for row in cells for v in row):
        excluded["missing"] += 1
        return None
    if any(not v.isascii() or not v.isdecimal() for row in cells for v in row):
        excluded["flaggedOrInvalid"] += 1
        return None
    rows = [(int(i), int(e), int(o), int(f)) for i, e, o, f in zip(*cells, strict=True)]
    if reason := _invalid(rows):
        excluded[reason] += 1
        return None
    return rows


def normalize(
    folder: Path, through: int, expected: dict[str, str] | None = None
) -> tuple[Ports, Evidence]:
    inputs = {name: _read(folder / name) for name in sources(through)}
    hashes = {name: storage.digest(raw) for name, raw in inputs.items()}
    if expected is not None and hashes != expected:
        raise ValueError("Eurostat source digests differ from the selected edition")
    updated = {}
    excluded: dict[str, Counter[Exclusion]] = defaultdict(Counter)
    flags: Counter[str] = Counter()
    labels = {}
    years: dict[str, dict[str, Year]] = defaultdict(dict)
    for end in tables(through):
        table = f"mar_go_qm_c{end}"
        metadata = json.loads(inputs[f"labels{end}.json"])
        if (
            metadata["extension"]["id"] != table.upper()
            or metadata["extension"]["lang"] != "EN"
            or metadata["dimension"]["time"]["category"]["index"] != {f"{end - 1}-Q1": 0}
        ):
            raise ValueError("Unexpected Eurostat label source")
        updated[str(end)] = datetime.fromisoformat(metadata["updated"])
        names = metadata["dimension"]["rep_mar"]["category"]["label"]
        labels.update(names)
        for code, series in _rows(inputs[f"{table}.gz"], end, through).items():
            if RESIDUAL.search(names[code]):
                continue
            ordered = [series[key] for key in SERIES if key in series]
            for y in range(end - 1, min(through, end) + 1):
                rows = _year(ordered, (y - end + 1) * QUARTERS, excluded[str(y)], flags)
                if rows:
                    years[code][str(y)] = rows
    data = Ports(
        edition=f"{FIRST}-{through}",
        ports=[
            Port(code=code, name=labels[code], years=records)
            for code, records in sorted(years.items())
        ],
    )
    return data, Evidence(
        hashes=hashes,
        updated=updated,
        flags=dict(flags),
        excluded={y: dict(c) for y, c in excluded.items()},
    )
