"""The frozen public edition contains only grades, times and anonymous aggregates."""

import json
from itertools import pairwise
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, NonNegativeInt, PositiveFloat, model_validator

from dataviz import storage
from dataviz.pipelines.waiting import REPLICATES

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

    @model_validator(mode="after")
    def check_flips(self) -> Self:
        for cohort in (self.mini, self.openHands):
            for stop, *flips in cohort:
                if any(step > stop for step in flips) or any(a >= b for a, b in pairwise(flips)):
                    raise ValueError("Grade changes must increase through the stop")
        return self


class Case(Record):
    task: str = Field(pattern=r"^[a-z0-9-]+$")
    agent: Literal["codex"]
    model: Literal["gpt-5.2@openai"]
    attempts: list[Attempt] = Field(min_length=5, max_length=5)

    @model_validator(mode="after")
    def check_times(self) -> Self:
        if any(a >= b for ((a, _), (b, _)) in pairwise(self.attempts)):
            raise ValueError("Finish times must increase")
        return self


class Race(Record):
    rows: Literal[52104]
    groups: Literal[8197]
    pairs: Literal[95]
    tasks: Literal[89]
    passes: Literal[18054]
    ever: Literal[4983]
    byDelay: list[NonNegativeInt] = Field(min_length=31, max_length=31)  # noqa: N815
    cases: list[Case] = Field(min_length=10, max_length=10)

    @model_validator(mode="after")
    def check_race(self) -> Self:
        if any(a > b for a, b in pairwise([*self.byDelay, self.ever])):
            raise ValueError("Deadline successes must increase or stay level up to the final count")
        if len({case.task for case in self.cases}) != len(self.cases):
            raise ValueError("Race tasks must be unique")
        return self


class Waiting(Record):
    edition: Literal["2026-12"]
    rewind: Rewind
    race: Race
    grid: list[Annotated[list[Cell], Field(min_length=45, max_length=45)]] = Field(
        min_length=31, max_length=31
    )

    @model_validator(mode="after")
    def check_grid(self) -> Self:
        previous = self.race.groups * 5 * 4
        for elapsed, row in enumerate(self.grid):
            pairs = sum(row[0][:4])
            if not 0 < pairs <= previous or pairs % 4:
                raise ValueError("Each ongoing run needs four comparisons")
            if elapsed == 0 and pairs != previous:
                raise ValueError("Every run starts at minute zero")
            previous = pairs
            for both, wait, restart, neither, low, high, omitted in row:
                if both + wait + restart + neither != pairs:
                    raise ValueError("Changing the horizon must preserve the eligible pairs")
                if low > high or omitted >= REPLICATES or omitted != row[0][-1]:
                    raise ValueError("Invalid bootstrap interval or omission count")
                if elapsed == 0 and (wait != restart or low or high or omitted):
                    raise ValueError("Minute zero requires symmetric outcomes")
            for earlier, later in pairwise(row):
                # A pair can move from one success to two as the deadline recedes.
                if (
                    later[0] < earlier[0]
                    or later[3] > earlier[3]
                    or later[0] + later[1] < earlier[0] + earlier[1]
                    or later[0] + later[2] < earlier[0] + earlier[2]
                ):
                    raise ValueError("A longer horizon cannot undo a pass")
        return self


class Sensitivity(Record):
    edition_sha256: str = Field(alias="editionSha256")
    blind_scores: list[NonNegativeInt] = Field(alias="blindSixtieths", min_length=31, max_length=31)
    tasks: list[Annotated[int, Field(ge=1, le=89)]] = Field(min_length=31, max_length=31)
    gaps: list[Annotated[list[Percentage], Field(min_length=45, max_length=45)]] = Field(
        alias="equalTaskGaps", min_length=31, max_length=31
    )

    def check_against(self, edition: Waiting) -> None:
        if self.tasks[0] != edition.race.tasks or any(a < b for a, b in pairwise(self.tasks)):
            raise ValueError(
                "Represented tasks must start with the full cohort and cannot increase"
            )
        if any(self.gaps[0]):
            raise ValueError("Equal task weights must also give a tie at minute zero")
        first, *later = edition.race.byDelay
        # Each successful group has at least one pass among at most five answers.
        # A group rescued by a later pass has at least one failure as well.
        if self.blind_scores[0] != 60 * first or any(
            not 12 * successes <= score <= 60 * first + 48 * (successes - first)
            for score, successes in zip(self.blind_scores[1:], later, strict=True)
        ):
            raise ValueError("Blind selection is inconsistent with the available passing answers")


def load() -> tuple[bytes, bytes]:
    """Both build profiles use the same compact, immutable research edition."""
    path = ROOT / "manifest.json"
    manifest = storage.read(path)
    supplement = storage.read(ROOT / "sensitivity.json")
    expected = {
        "edition": EDITION,
        "manifest": path.as_posix(),
        "sha256": storage.digest(manifest),
        "sensitivitySha256": storage.digest(supplement),
    }
    if storage.selection()["active"].get("waiting") != expected:
        raise ValueError("Invalid waiting edition reference")
    raw = storage.read(ROOT / "waiting.json")
    edition = Waiting.model_validate_json(raw)
    details = json.loads(manifest)
    if details["edition"] != EDITION or details["output"] != {
        "path": "waiting.json",
        "sha256": storage.digest(raw),
        "bytes": len(raw),
    }:
        raise ValueError("Waiting edition differs from manifest")
    sensitivity = Sensitivity.model_validate_json(supplement)
    if sensitivity.edition_sha256 != storage.digest(raw):
        raise ValueError("Sensitivity analysis belongs to another edition")
    sensitivity.check_against(edition)
    return raw, supplement
