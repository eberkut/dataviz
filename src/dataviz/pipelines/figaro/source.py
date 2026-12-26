"""Reconstruct selected final-demand accounts from the complete world input-output table."""

import gzip
import io
import ssl
from itertools import product
from typing import TYPE_CHECKING

import httpx2
import numpy as np

from dataviz import storage
from dataviz.download import download

from .snapshot import EDITION, EU, ORIGINS, SECTORS, SOURCES, YEARS, Account, Figaro

if TYPE_CHECKING:
    from pathlib import Path

    from numpy.typing import NDArray

INDUSTRIES = (  # noqa: SIM905 - retain a compact list of industry codes
    "A01 A02 A03 B C10-12 C13-15 C16 C17 C18 C19 C20 C21 C22 C23 C24 C25 C26 C27 C28 C29 "
    "C30 C31_32 C33 D35 E36 E37-39 F G45 G46 G47 H49 H50 H51 H52 H53 I J58 J59_60 J61 J62_63 "
    "K64 K65 K66 L M69_70 M71 M72 M73 M74_75 N77 N78 N79 N80-82 O84 P85 Q86 Q87_88 R90-92 "
    "R93 S94 S95 S96 T U"
).split()
DOMESTIC = ("B2A3G", "D1", "D21X31", "D29X39", "OP_NRES", "OP_RES")
FINAL_USE = {"P51G", "P5M", "P3_S13", "P3_S14", "P3_S15"}
HEADER = r"freq,ind_use,ind_ava,c_dest,unit,c_orig\TIME_PERIOD"
RESIDUAL_LIMIT = 1e-8


def acquire(folder: Path) -> None:
    if folder.absolute() != folder.resolve():
        raise ValueError("Unsafe archive directory")
    folder.mkdir(parents=True)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    with httpx2.Client(verify=context, timeout=httpx2.Timeout(120, connect=10)) as client:
        for name, spec in SOURCES.items():
            digest = download(client, spec["url"], folder / name, spec["bytes"])
            if digest != spec["sha256"]:
                raise ValueError(f"{name} differs from FIGARO 2026")


def _verified(path: Path) -> bytes:
    spec = SOURCES[path.name]
    if (
        path.absolute() != path.resolve()
        or not path.is_file()
        or path.stat().st_size != spec["bytes"]
    ):
        raise ValueError(f"Unsafe input or incorrect size for {path.name}")
    raw = path.read_bytes()
    if storage.digest(raw) != spec["sha256"]:
        raise ValueError(f"{path.name} differs from FIGARO 2026")
    return raw


def _parse(raw: bytes, users: dict[tuple[str, str], int]) -> NDArray[np.float64]:
    size = len(users)
    suppliers = users | {(code, "DOM"): size + i for i, code in enumerate(DOMESTIC)}
    with gzip.open(io.BytesIO(raw), "rt", encoding="ascii") as stream:
        if next(stream, "").split() != [HEADER, *YEARS]:
            raise ValueError("Unexpected FIGARO dimensions or years")
        table = np.full((len(suppliers), size, len(YEARS)), np.nan)
        seen = np.zeros((len(suppliers), size), dtype=bool)
        for line in stream:
            key, first, second, third = line.split("\t")
            frequency, use, supply, destination, unit, origin = key.split(",")
            if frequency != "A" or unit != "MIO_EUR":
                raise ValueError("Expected annual amounts in millions of euros")
            if use in FINAL_USE:
                continue
            try:
                row = suppliers[supply, origin]
                column = users[use, destination]
            except KeyError as error:
                raise ValueError("Unexpected FIGARO industry or geography") from error
            if seen[row, column]:
                raise ValueError("Duplicate FIGARO observation")
            seen[row, column] = True
            table[row, column] = float(first), float(second), float(third)
    if not np.isfinite(table).all():
        raise ValueError("Incomplete or non-finite FIGARO matrix")
    return table


def _orientation(table: NDArray[np.float64], users: dict[tuple[str, str], int]) -> None:
    austria, spain = users["C29", "AT"], users["C29", "ES"]
    flows = table[spain, austria, -1], table[austria, spain, -1]
    if flows != (153.390, 78.566):
        raise ValueError("Unexpected direction of 2024 vehicle inputs")


def _solve(
    table: NDArray[np.float64], users: dict[tuple[str, str], int]
) -> dict[str, dict[str, Account]]:
    size = len(users)
    inputs = table[:size]
    surplus, pay, tax, production_tax, nonresidents, residents = table[size:]
    if nonresidents.any() or residents.any():
        raise ValueError("Unexpected residence adjustments")
    value = surplus + pay + production_tax
    output = inputs.sum(axis=0) + value + tax
    zero = output == 0
    if (output < 0).any() or table[:, zero].any() or inputs[zero].any():
        raise ValueError("Negative output or nonzero flows at zero output")
    denominator = np.where(zero, np.inf, output)
    direct = value / denominator
    selected = list(product(SECTORS, EU))
    columns = [users[key] for key in selected]
    if zero[columns].any():
        raise ValueError("Cannot publish an undefined producer account")

    # Each column requests €100 from one producer. Retain all intermediate rounds.
    system = np.eye(size) - inputs / denominator
    demand = np.zeros((size, len(columns)))
    demand[columns, np.arange(len(columns))] = 100
    required = np.linalg.solve(system, demand)
    if np.max(np.abs(system @ required - demand)) > RESIDUAL_LIMIT:
        raise ValueError("FIGARO solve residual exceeds tolerance")
    by_origin = (direct[:, None] * required).reshape(-1, len(ORIGINS), len(columns)).sum(axis=0)
    taxes = (tax / denominator) @ required
    accounts: dict[str, dict[str, Account]] = {sector: {} for sector in SECTORS}
    for i, (sector, country) in enumerate(selected):
        column = columns[i]
        accounts[sector][country] = Account(
            va=dict(zip(ORIGINS, by_origin[:, i], strict=True)),
            direct=100 * direct[column],
            tax=taxes[i],
            outputBn=output[column] / 1000,
        )
    return accounts


def transform(folder: Path) -> Figaro:
    _verified(folder / "metadata.htm")
    users: dict[tuple[str, str], int] = {
        key: i for i, key in enumerate(product(INDUSTRIES, ORIGINS))
    }
    table = _parse(_verified(folder / "bulk.gz"), users)
    _orientation(table, users)
    accounts = {year: _solve(table[:, :, i], users) for i, year in enumerate(YEARS)}
    return Figaro(edition=EDITION, accounts=accounts)
