"""Read annual Eurostat bulk tables by dimension name and retain observation flags."""

import csv
import gzip
import io
import re
import ssl
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Annotated, Literal, NamedTuple, Self

import httpx2
from pydantic import BaseModel, ConfigDict, Field, model_validator

from dataviz import storage
from dataviz.download import download

if TYPE_CHECKING:
    from pathlib import Path

FIRST = 2010
MAX_TONNES = 10**12
MAX_TSV = 32_000_000
GROUPS = ("CPA_C26", "CPA_C27", "CPA_C29")


class Selection(NamedTuple):
    dataset: str
    filters: dict[str, str]
    series: str
    items: tuple[str, ...]
    column: str
    fields: tuple[str, ...]

    @property
    def url(self) -> str:
        return (
            "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/"
            f"{self.dataset}?format=TSV&compressed=true"
        )


PRODUCTS = Selection(
    "env_ac_rmefd",
    {"freq": "A", "unit": "THS_T", "geo": "EU27_2020", "indic_env": "RMC"},
    "material",
    ("MF221", "MF21", "MF227", "MF222"),
    "cpa08",
    ("CPA_F", *GROUPS, "TOTAL"),
)
COUNTRIES = Selection(
    "env_ac_rme",
    {"freq": "A", "unit": "THS_T", "material": "MF2"},
    "geo",
    ("BG", "ES", "FR", "IT", "AT", "PL", "PT", "RO", "FI", "SE"),
    "indic_env",
    ("DE", "RMC"),
)


class Cell(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    t: Annotated[int, Field(ge=-MAX_TONNES, le=MAX_TONNES)] | None
    flags: Literal["", "e", "i", "ei"]


type Row = dict[str, Cell]
type Year = Annotated[str, Field(pattern=r"^[0-9]{4}$")]
type Table = dict[Year, dict[str, Row]]
type Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


def _cell(value: str) -> Cell:
    match = re.fullmatch(r"(:|[0-9]{1,10}(?:\.[0-9]{1,3})?)((?:\s+[ei]+)*)", value.strip())
    if not match:
        raise ValueError("Invalid tonnes or unrecognised Eurostat flag")
    number, flags = match.groups()
    return Cell.model_validate(
        {
            "t": None if number == ":" else int(Decimal(number) * 1000),
            "flags": "".join(sorted(set("".join(flags.split())))),
        }
    )


def _combine(*terms: tuple[int, Cell]) -> Cell:
    flags = "".join(sorted({flag for _, cell in terms for flag in cell.flags}))
    values = [sign * cell.t for sign, cell in terms if cell.t is not None]
    return Cell.model_validate(
        {"t": sum(values) if len(values) == len(terms) else None, "flags": flags}
    )


def derive(row: Row) -> Row:
    groups = _combine(*[(1, row[key]) for key in GROUPS])
    return {
        "groups": groups,
        "gap": _combine((1, row["CPA_F"]), (-1, groups)),
        "other": _combine((1, row["TOTAL"]), (-1, row["CPA_F"]), (-1, groups)),
    }


def _check_table(table: Table, spec: Selection, retrieved: date) -> None:
    calendar = [str(year) for year in range(FIRST, FIRST + len(table))]
    if not table or sorted(table) != calendar or int(max(table)) > retrieved.year:
        raise ValueError("Invalid annual coverage")
    fields = set(spec.fields)
    if spec == PRODUCTS:
        fields.update(("groups", "gap", "other"))
    for entries in table.values():
        if entries.keys() != set(spec.items):
            raise ValueError("Unexpected Eurostat series")
        for row in entries.values():
            if row.keys() != fields:
                raise ValueError("Invalid series fields")
            if spec == PRODUCTS and not derive(row).items() <= row.items():
                raise ValueError("Inconsistent product calculation")
            if any(cell.t is not None and cell.t < 0 for key, cell in row.items() if key != "gap"):
                raise ValueError("Negative gross ore tonnage")


def latest_common(products: Table, countries: Table) -> int:
    for year in sorted(products.keys() & countries.keys(), reverse=True):
        if all(
            cell.t is not None
            for table in (products, countries)
            for row in table[year].values()
            for cell in row.values()
        ):
            return int(year)
    raise ValueError("No complete year common to both Eurostat tables")


class Materials(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    schema_version: Literal[1] = Field(alias="schemaVersion")
    edition: Year
    retrieved: date
    sha256: dict[str, Digest]
    latest: int = Field(alias="latestCommonYear", ge=FIRST)
    products: Table
    countries: Table

    @model_validator(mode="after")
    def check(self) -> Self:
        if self.retrieved > datetime.now(UTC).date() or self.sha256.keys() != {
            PRODUCTS.dataset,
            COUNTRIES.dataset,
        }:
            raise ValueError("Invalid Eurostat provenance")
        _check_table(self.products, PRODUCTS, self.retrieved)
        _check_table(self.countries, COUNTRIES, self.retrieved)
        if str(self.latest) != self.edition or self.latest != latest_common(
            self.products, self.countries
        ):
            raise ValueError("Incorrect latest complete common year")
        return self


def _header(columns: list[str], spec: Selection) -> tuple[list[str], list[str]]:
    key, *columns = columns
    dimensions, separator, extra = key.partition("\\TIME_PERIOD")
    dims = dimensions.split(",")
    if not separator or extra or sorted(dims) != sorted([*spec.filters, spec.series, spec.column]):
        raise ValueError("Unexpected Eurostat dimensions")
    years = [y.strip() for y in columns]
    if (
        str(FIRST) not in years
        or years != [str(int(years[0]) + i) for i in range(len(years))]
        or int(years[-1]) > datetime.now(UTC).year
    ):
        raise ValueError("Unexpected Eurostat years")
    return dims, years


def parse(raw: bytes, spec: Selection) -> Table:
    reader = csv.reader(io.StringIO(raw.decode("utf-8-sig")), delimiter="\t")
    dims, years = _header(next(reader, [""]), spec)
    result: Table = {y: {item: {} for item in spec.items} for y in years if int(y) >= FIRST}
    for key, *cells in reader:
        meta = dict(zip(dims, key.split(","), strict=True))
        item, field = meta[spec.series], meta[spec.column]
        if (
            not spec.filters.items() <= meta.items()
            or item not in spec.items
            or field not in spec.fields
        ):
            continue
        for year, raw_cell in zip(years, cells, strict=True):
            if year in result:
                row = result[year][item]
                if field in row:
                    raise ValueError("Duplicate Eurostat series")
                row[field] = _cell(raw_cell)
    for entries in result.values():
        for row in entries.values():
            if row.keys() != set(spec.fields):
                raise ValueError("Missing Eurostat series")
            if spec == PRODUCTS:
                row.update(derive(row))
    return result


def acquire(folder: Path) -> None:
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    with httpx2.Client(
        verify=context,
        headers={"User-Agent": "dataviz materials (https://github.com/eberkut/dataviz)"},
        timeout=httpx2.Timeout(60, connect=10),
        follow_redirects=False,
    ) as client:
        for spec in (PRODUCTS, COUNTRIES):
            download(client, spec.url, folder / f"{spec.dataset}.tsv.gz", MAX_TSV)


def normalize(folder: Path, retrieved: date) -> Materials:
    hashes = {}
    tables = []
    for spec in (PRODUCTS, COUNTRIES):
        path = folder / f"{spec.dataset}.tsv.gz"
        if not path.is_file() or path.stat().st_size > MAX_TSV:
            raise ValueError("Missing or oversized Eurostat source")
        with path.open("rb") as source:
            compressed = source.peek(2).startswith(b"\x1f\x8b")
            with gzip.GzipFile(fileobj=source) if compressed else source as stream:
                raw = stream.read(MAX_TSV + 1)
        if len(raw) > MAX_TSV:
            raise ValueError("Decompressed Eurostat source exceeds byte budget")
        hashes[spec.dataset] = storage.digest(raw)
        tables.append(parse(raw, spec))
    products, countries = tables
    latest = latest_common(products, countries)
    return Materials(
        schemaVersion=1,
        edition=str(latest),
        retrieved=retrieved,
        sha256=hashes,
        latestCommonYear=latest,
        products=products,
        countries=countries,
    )
