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
# Keep the published aggregate separate from its leaves. MF22 and MF226 are subtotals.
ORES = (
    "MF21",
    "MF221",
    "MF222",
    "MF223",
    "MF224",
    "MF225",
    "MF2261",
    "MF2262",
    "MF2263",
    "MF227",
    "MF228",
    "MF229",
)
FINAL_USES = (
    "CPA_A01",
    "CPA_A02",
    "CPA_A03",
    "CPA_B",
    "CPA_C10-12",
    "CPA_C13-15",
    "CPA_C16",
    "CPA_C17",
    "CPA_C18",
    "CPA_C19",
    "CPA_C20",
    "CPA_C21",
    "CPA_C22",
    "CPA_C23",
    "CPA_C24",
    "CPA_C25",
    "CPA_C26",
    "CPA_C27",
    "CPA_C28",
    "CPA_C29",
    "CPA_C30",
    "CPA_C31_32",
    "CPA_C33",
    "CPA_D",
    "CPA_E36",
    "CPA_E37-39",
    "CPA_F",
    "CPA_G45",
    "CPA_G46",
    "CPA_G47",
    "CPA_H49",
    "CPA_H50",
    "CPA_H51",
    "CPA_H52",
    "CPA_H53",
    "CPA_I",
    "CPA_J58",
    "CPA_J59_60",
    "CPA_J61",
    "CPA_J62_63",
    "CPA_K64",
    "CPA_K65",
    "CPA_K66",
    "CPA_L",
    "CPA_M69_70",
    "CPA_M71",
    "CPA_M72",
    "CPA_M73",
    "CPA_M74_75",
    "CPA_N77",
    "CPA_N78",
    "CPA_N79",
    "CPA_N80-82",
    "CPA_O",
    "CPA_P",
    "CPA_Q86",
    "CPA_Q87_88",
    "CPA_R90-92",
    "CPA_R93",
    "CPA_S94",
    "CPA_S95",
    "CPA_S96",
    "CPA_T",
    "CPA_U",
)
EU = (
    "AT",
    "BE",
    "BG",
    "CY",
    "CZ",
    "DE",
    "DK",
    "EE",
    "EL",
    "ES",
    "FI",
    "FR",
    "HR",
    "HU",
    "IE",
    "IT",
    "LT",
    "LU",
    "LV",
    "MT",
    "NL",
    "PL",
    "PT",
    "RO",
    "SE",
    "SI",
    "SK",
)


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
    ("MF2", *ORES),
    "cpa08",
    (*FINAL_USES, "TOTAL"),
)
COUNTRIES = Selection(
    "env_ac_rme",
    {"freq": "A", "unit": "THS_T", "material": "MF2"},
    "geo",
    EU,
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
    match = re.fullmatch(r"(:|-?[0-9]{1,10}(?:\.[0-9]{1,3})?)((?:\s+[ei]+)*)", value.strip())
    if not match:
        raise ValueError("Invalid tonnes or unrecognised Eurostat flag")
    number, flags = match.groups()
    return Cell.model_validate(
        {
            "t": None if number == ":" else int(Decimal(number) * 1000),
            "flags": "".join(sorted(set("".join(flags.split())))),
        }
    )


def _reconcile(total: Cell, parts: list[Cell]) -> None:
    # Each source estimate is independently rounded to the nearest tonne.
    # A missing term makes the sum unknown, even when Eurostat publishes the total.
    values = [cell.t for cell in parts if cell.t is not None]
    if (
        total.t is not None
        and len(values) == len(parts)
        and (2 * abs(total.t - sum(values)) > len(parts) + 1)
    ):
        raise ValueError("Eurostat breakdown does not reconcile with the published total")


def _check_entries(entries: dict[str, Row], spec: Selection) -> None:
    if entries.keys() != set(spec.items):
        raise ValueError("Unexpected Eurostat series")
    for row in entries.values():
        if row.keys() != set(spec.fields):
            raise ValueError("Invalid or missing Eurostat series fields")
        # Changes in inventories and valuables can make individual final uses negative.
        totals = [row["TOTAL"]] if spec == PRODUCTS else row.values()
        if any(cell.t is not None and cell.t < 0 for cell in totals):
            raise ValueError("Negative gross ore tonnes")
        if spec == PRODUCTS:
            _reconcile(row["TOTAL"], [row[key] for key in FINAL_USES])
    if spec == PRODUCTS:
        for field in spec.fields:
            _reconcile(entries["MF2"][field], [entries[ore][field] for ore in ORES])


def _check_table(table: Table, spec: Selection, retrieved: date) -> None:
    calendar = [str(year) for year in range(FIRST, FIRST + len(table))]
    if not table or sorted(table) != calendar or int(max(table)) > retrieved.year:
        raise ValueError("Invalid annual coverage")
    for entries in table.values():
        _check_entries(entries, spec)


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
    schema_version: Literal[2] = Field(alias="schemaVersion")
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
        for year in self.products.keys() & self.countries.keys():
            _reconcile(
                self.products[year]["MF2"]["TOTAL"],
                [row["RMC"] for row in self.countries[year].values()],
            )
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
        _check_entries(entries, spec)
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
        schemaVersion=2,
        edition=str(latest),
        retrieved=retrieved,
        sha256=hashes,
        latestCommonYear=latest,
        products=products,
        countries=countries,
    )
