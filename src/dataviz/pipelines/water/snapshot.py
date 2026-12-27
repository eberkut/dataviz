"""Fixed 2020 water accounts for the 40 metropolitan basins."""

from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, NonNegativeInt, model_validator

from dataviz import storage

ACTIVE = Path("data/water")
EDITION = "2020"
URL = "https://www.strategie-plan.gouv.fr/files/2025-02/Prelevements%20et%20Consommations_Publication.xlsx"
SHA256 = "08570c75cbe41b9ca7b8467cffc8742d3b2c0bc1101bf06245c8d00436697bdc"
SIZE = 248_651
USES = ("Canaux", "Elevage", "Energie", "Industrie", "Irrigation", "Résidentiel", "Tertiaire")
# Workbook spellings in source order. Only energy has gaps in coverage.
HAS_ENERGY = {
    "Rhin": True,
    "Moselle": True,
    "Meuse": True,
    "Sambre": True,
    "Escaut": True,
    "rivières d''Ile-de-France": True,
    "Seine amont": True,
    "vallée de la Marne": False,
    "côtiers Artois embouchure Seine": False,
    "Oise": False,
    "Seine aval": False,
    "côtiers Normands": True,
    "côtiers Bretons": True,
    "Vilaine": False,
    "Loire source": False,
    "Allier": True,
    "Loire moyenne": True,
    "Vienne à la Maine": True,
    "Creuse": False,
    "Mayenne": False,
    "Loire aval": True,
    "côtiers sud de la Loire": False,
    "Garonne amont": False,
    "Garonne aval": True,
    "Tarn": False,
    "Lot": False,
    "Dordogne": False,
    "Adour": False,
    "Charente": False,
    "côtiers aquitain et charentais": False,
    "Saône amont": False,
    "Doubs": False,
    "Saône aval": False,
    "Rhône amont": True,
    "Rhône aval": True,
    "Isère et Drôme": False,
    "Durance": False,
    "côtiers du Languedoc Roussillon": False,
    "côtiers de Côte d''Azur": True,
    "Corse": False,
}

type Basin = Annotated[str, Field(pattern=f"^({'|'.join(HAS_ENERGY)})$")]
type Pair = Annotated[
    tuple[NonNegativeInt, NonNegativeInt],
    Field(description="Withdrawal and consumption, each in units of 10,000 m³."),
]
type Year = Annotated[
    list[Pair], Field(min_length=12, max_length=12, description="January to December.")
]
type Profile = Annotated[
    list[Year | None],
    Field(min_length=len(USES), max_length=len(USES), description=", ".join(USES)),
]


class Water(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    edition: Literal["2020"]
    basins: dict[Basin, Profile] = Field(min_length=len(HAS_ENERGY))

    def encode(self) -> bytes:
        return (self.model_dump_json() + "\n").encode()

    @model_validator(mode="after")
    def check(self) -> Self:
        for basin, profile in self.basins.items():
            for use, year in zip(USES, profile, strict=True):
                if (year is None) != (use == "Energie" and not HAS_ENERGY[basin]):
                    raise ValueError(f"Unexpected coverage for {basin}, {use}")
                if year and any(c > w for w, c in year):
                    raise ValueError(f"Consumption exceeds withdrawals for {basin}, {use}")
        return self


def manifest(raw: bytes) -> bytes:
    return storage.pretty(
        {
            "schemaVersion": 1,
            "edition": EDITION,
            "publisher": "France Stratégie",
            "terms": "https://www.strategie-plan.gouv.fr/mentions-legales",
            "workbookModified": "2025-02-11",
            "retrieved": "2026-12-27",
            "sources": {"data.xlsx": {"url": URL, "sha256": SHA256, "bytes": SIZE}},
            "sheets": ["Prélèvements", "Consommations"],
            "column": "D",
            "unit": "10 000 m³",
            "uses": USES,
            "path": "water.json",
            "bytes": len(raw),
            "sha256": storage.digest(raw),
        }
    )


def load() -> tuple[str, bytes]:
    path = ACTIVE / "manifest.json"
    info = storage.read(path)
    expected = {"edition": EDITION, "manifest": str(path), "sha256": storage.digest(info)}
    if storage.selection()["active"].get("water") != expected:
        raise ValueError("Invalid water edition reference")
    raw = storage.read(ACTIVE / "water.json")
    if manifest(raw) != info or Water.model_validate_json(raw).encode() != raw:
        raise ValueError("Water payload or provenance mismatch")
    return EDITION, raw
