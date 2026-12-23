"""The frozen public edition contains only grades, times and anonymous aggregates."""

import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, NonNegativeInt, PositiveFloat

from dataviz import storage

ROOT = Path("data/waiting")
EDITION = "2026-12"
type Step = Annotated[int, Field(ge=1, le=100)]
type Cohort = Annotated[
    list[Annotated[list[Step], Field(min_length=1)]], Field(min_length=500, max_length=500)
]
type Attempt = tuple[PositiveFloat, Literal[0, 1]]
type Percentage = Annotated[float, Field(ge=-100, le=100)]
type Cell = tuple[
    NonNegativeInt,
    NonNegativeInt,
    NonNegativeInt,
    NonNegativeInt,
    Percentage,
    Percentage,
    NonNegativeInt,
]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Rewind(Record):
    mini: Cohort
    openHands: Cohort  # noqa: N815 - public JSON


class Case(Record):
    task: str = Field(pattern=r"^[a-z0-9-]+$")
    agent: Literal["codex"]
    model: Literal["gpt-5.2@openai"]
    attempts: list[Attempt] = Field(min_length=5, max_length=5)


class Race(Record):
    rows: Literal[52104]
    groups: Literal[8197]
    pairs: Literal[95]
    tasks: Literal[89]
    passes: Literal[18054]
    ever: Literal[4983]
    byDelay: list[NonNegativeInt] = Field(min_length=31, max_length=31)  # noqa: N815
    cases: list[Case] = Field(min_length=10, max_length=10)


class Waiting(Record):
    edition: Literal["2026-12"]
    rewind: Rewind
    race: Race
    grid: list[Annotated[list[Cell], Field(min_length=45, max_length=45)]] = Field(
        min_length=31, max_length=31
    )


def load() -> bytes:
    """Both build profiles use the same compact, immutable research edition."""
    path = ROOT / "manifest.json"
    manifest = storage.read(path)
    expected = {"edition": EDITION, "manifest": path.as_posix(), "sha256": storage.digest(manifest)}
    if storage.selection()["active"].get("waiting") != expected:
        raise ValueError("Invalid waiting edition reference")
    raw = storage.read(ROOT / "waiting.json")
    Waiting.model_validate_json(raw)
    details = json.loads(manifest)
    if details["edition"] != EDITION or details["output"] != {
        "path": "waiting.json",
        "sha256": storage.digest(raw),
        "bytes": len(raw),
    }:
        raise ValueError("Waiting edition differs from manifest")
    return raw
