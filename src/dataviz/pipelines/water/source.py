"""Read the pinned workbook without evaluating formulas or loading external links."""

import ssl
from decimal import Decimal
from io import BytesIO
from typing import TYPE_CHECKING
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import httpx2

from dataviz import storage
from dataviz.download import download

from . import snapshot as db

if TYPE_CHECKING:
    from pathlib import Path

MONTHS = (
    "Janvier",
    "Février",
    "Mars",
    "Avril",
    "Mai",
    "Juin",
    "Juillet",
    "Aout",
    "Septembre",
    "Octobre",
    "Novembre",
    "Décembre",
)
HEADER = ["Bassin Versant", "Secteur", "Mois", "2020"]
UNITS = "Toutes les valeurs sont en millions de mètres cubes"
WEATHER = "2020 (colonne D) - Année simulée selon notre modèle avec la météo réelle de l'année 2020"
TOLERANCE = Decimal("5e-14")
type Key = tuple[str, str, str]


def acquire(folder: Path) -> None:
    if folder.absolute() != folder.resolve():
        raise ValueError("Unsafe archive directory")
    folder.mkdir(parents=True)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    with httpx2.Client(verify=context, timeout=60) as client:
        if download(client, db.URL, folder / "data.xlsx", db.SIZE) != db.SHA256:
            raise ValueError("Water workbook differs from the selected edition")


def _records(rows: list[list[str]]) -> dict[Key, int]:
    header, *observations = rows
    if header != HEADER:
        raise ValueError("Expected 2020 in column D after basin, sector and month")
    result = {}
    for basin, use, month, raw in observations:
        key = basin, use, month
        if key in result or basin not in db.HAS_ENERGY or use not in db.USES or month not in MONTHS:
            raise ValueError(f"Duplicate or unknown water key {key}")
        value = Decimal(raw)
        rounded = round(value, 2)
        if value < 0 or abs(value - rounded) > TOLERANCE:
            raise ValueError(f"Invalid volume or unexpected precision for {key}")
        result[key] = int(rounded * 100)
    return result


def _join(withdrawals: dict[Key, int], consumption: dict[Key, int]) -> db.Water:
    if withdrawals.keys() != consumption.keys():
        raise ValueError("Withdrawal and consumption keys differ")
    basins: dict[str, db.Profile] = {}
    for basin in db.HAS_ENERGY:
        profile = []
        for use in db.USES:
            year = [
                (withdrawals[key], consumption[key])
                for month in MONTHS
                if (key := (basin, use, month)) in withdrawals
            ]
            profile.append(year or None)
        basins[basin] = profile
    return db.Water(edition=db.EDITION, basins=basins)


def transform(folder: Path) -> db.Water:
    raw = storage.read(folder / "data.xlsx")
    if len(raw) != db.SIZE or storage.digest(raw) != db.SHA256:
        raise ValueError("Water workbook differs from the selected edition")
    with ZipFile(BytesIO(raw)) as workbook:

        def xml(name: str) -> ET.Element:
            return ET.fromstring(workbook.read(f"xl/{name}.xml"))  # noqa: S314 - pinned SHA-256

        strings = ["".join(item.itertext()) for item in xml("sharedStrings")]
        names = [s.get("name") for s in xml("workbook").findall(".//{*}sheet")]
        if (
            names != ["A lire", "Prélèvements", "Consommations"]
            or UNITS not in strings
            or not any(WEATHER in label for label in strings)
        ):
            raise ValueError("Unexpected water sheets, units or weather scenario")

        def sheet(number: int) -> dict[Key, int]:
            rows = []
            for row in xml(f"worksheets/sheet{number}").findall(".//{*}row"):
                cells = {}
                for cell in row.findall("{*}c"):
                    column = cell.attrib["r"].rstrip("0123456789")
                    if column in {"A", "B", "C", "D"}:
                        value = cell.findtext("{*}v", default="")
                        cells[column] = strings[int(value)] if cell.get("t") == "s" else value
                rows.append([cells[column] for column in "ABCD"])
            return _records(rows)

        return _join(sheet(2), sheet(3))
