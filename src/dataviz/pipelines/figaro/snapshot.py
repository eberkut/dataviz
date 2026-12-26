"""The fixed 2026 edition covers all EU producers in nine industries."""

import math
from pathlib import Path
from typing import Annotated, Literal, Self, TypedDict

from pydantic import BaseModel, ConfigDict, Field, NonNegativeFloat, PositiveFloat, model_validator

from dataviz import storage

ACTIVE = Path("data/figaro")
EDITION = "2026"
YEARS = ("2022", "2023", "2024")
SECTORS = ("C29", "C24", "C10-12", "C27", "C28", "C26", "C21", "C30", "C13-15")
EU = "AT BE BG CY CZ DE DK EE EL ES FI FR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split()  # noqa: SIM905 - keep related geography codes together
ORIGINS = sorted(
    EU + "AL AR AU BR CA CH CN ID IN JP KR ME MK MX NO RS RU SA TR UK US WRL_REST ZA".split()  # noqa: SIM905 - as above
)
TOLERANCE = 1e-6


class Source(TypedDict):
    url: str
    sha256: str
    bytes: int


SOURCES: dict[str, Source] = {
    "bulk.gz": {
        "url": "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/naio_10_fcp_ii4?format=TSV&compressed=true",
        "sha256": "f666346283d8ff70019d99d8f5c39d252e962d92bea44a181be04c181acf6817",
        "bytes": 74_357_190,
    },
    "metadata.htm": {
        "url": "https://ec.europa.eu/eurostat/cache/metadata/en/naio_10_fcp_esms.htm",
        "sha256": "a565466e46e07fbc4341b638b11fe062d4d3a18842e3447f5e30683dc8025b41",
        "bytes": 266_393,
    },
}

type Origin = Annotated[str, Field(pattern=f"^({'|'.join(ORIGINS)})$")]
type Producer = Annotated[str, Field(pattern=f"^({'|'.join(EU)})$")]
type Sector = Annotated[str, Field(pattern=f"^({'|'.join(SECTORS)})$")]
type Year = Annotated[str, Field(pattern=f"^({'|'.join(YEARS)})$")]


class Account(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    va: dict[Origin, NonNegativeFloat] = Field(min_length=len(ORIGINS))
    direct: NonNegativeFloat
    tax: float
    output_bn: PositiveFloat = Field(alias="outputBn")

    @model_validator(mode="after")
    def check(self) -> Self:
        if abs(math.fsum(self.va.values()) + self.tax - 100) > TOLERANCE:
            raise ValueError("Value added and net product taxes must sum to 100")
        return self


type Producers = Annotated[dict[Producer, Account], Field(min_length=len(EU))]
type Industries = Annotated[dict[Sector, Producers], Field(min_length=len(SECTORS))]


class Figaro(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    edition: Literal["2026"]
    accounts: dict[Year, Industries] = Field(min_length=len(YEARS))

    def encode(self) -> bytes:
        return (self.model_dump_json(by_alias=True) + "\n").encode()

    @model_validator(mode="after")
    def check(self) -> Self:
        for industries in self.accounts.values():
            for producers in industries.values():
                for country, account in producers.items():
                    if account.direct > account.va[country]:
                        raise ValueError("Negative domestic supplier contribution")
        return self


def manifest(raw: bytes) -> bytes:
    return storage.pretty(
        {
            "schemaVersion": 1,
            "edition": EDITION,
            "publisher": "Eurostat",
            "terms": "https://ec.europa.eu/eurostat/help/copyright-notice",
            "sources": SOURCES,
            "table": "naio_10_fcp_ii4",
            "years": YEARS,
            "unit": "EUR per 100 EUR of final demand at current basic prices",
            "outputUnit": "billion EUR",
            "path": "figaro.json",
            "bytes": len(raw),
            "sha256": storage.digest(raw),
        }
    )


def load() -> tuple[str, bytes]:
    path = ACTIVE / "manifest.json"
    info = storage.read(path)
    expected = {"edition": EDITION, "manifest": str(path), "sha256": storage.digest(info)}
    if storage.selection()["active"].get("figaro") != expected:
        raise ValueError("Invalid FIGARO edition reference")
    raw = storage.read(ACTIVE / "figaro.json")
    if manifest(raw) != info or Figaro.model_validate_json(raw).encode() != raw:
        raise ValueError("FIGARO payload or provenance mismatch")
    return EDITION, raw
