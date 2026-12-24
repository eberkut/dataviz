"""Verify the selected footprint edition and compare annual Eurostat revisions."""

import json
import subprocess
from collections import Counter
from datetime import UTC, date, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING

from pydantic import BaseModel, ConfigDict, Field

from dataviz import storage

from . import source
from .source import COUNTRIES, FIRST, PRODUCTS, Digest, Materials

if TYPE_CHECKING:
    from collections.abc import Iterator

    from .source import Cell

ACTIVE = Path("data/materials")
MANIFEST = "manifest.json"
PAYLOAD = "materials.json"
MAX_EXAMPLES = 20
METHOD = 2
LARGE_REVISION_PERCENT = 25


class Pipeline(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    commit: str | None = Field(pattern=r"^[a-f0-9]{40}$")
    sha256: Digest


def _pipeline(commit: str | None) -> Pipeline:
    """Only credit a Git revision if it contains the exact transform used."""
    raw = Path(source.__file__).read_bytes()
    if commit:
        blob = subprocess.run(  # noqa: S603 - commit is a validated full Git object ID
            ["git", "--no-pager", "show", f"{commit}:src/dataviz/pipelines/materials/source.py"],  # noqa: S607 - use Git from PATH
            capture_output=True,
            check=False,
        )
        if blob.returncode or blob.stdout != raw:
            commit = None
    return Pipeline(commit=commit, sha256=storage.digest(raw))


def _inputs(data: Materials) -> Iterator[tuple[str, Cell]]:
    for spec, table in ((PRODUCTS, data.products), (COUNTRIES, data.countries)):
        for year in sorted(table):
            for item in spec.items:
                for key in spec.fields:
                    yield f"{year}/{item}/{key}", table[year][item][key]


def coverage(data: Materials) -> dict:
    inputs = dict(_inputs(data))
    return {
        "start": FIRST,
        "productsEnd": int(max(data.products)),
        "countriesEnd": int(max(data.countries)),
        "latestCommonYear": data.latest,
        "cells": len(inputs),
        "missing": sum(cell.t is None for cell in inputs.values()),
        "flags": Counter(cell.flags for cell in inputs.values() if cell.flags),
    }


def _manifest(data: Materials, raw: bytes, pipeline: Pipeline) -> bytes:
    return storage.pretty(
        {
            "schemaVersion": 1,
            "methodVersion": METHOD,
            "edition": data.edition,
            "publisher": "Eurostat",
            "terms": "https://ec.europa.eu/eurostat/help/copyright-notice",
            "retrieved": data.retrieved.isoformat(),
            "pipeline": pipeline.model_dump(),
            "sources": [
                {
                    "dataset": spec.dataset,
                    "url": spec.url,
                    "dimensions": {
                        **spec.filters,
                        spec.series: spec.items,
                        spec.column: spec.fields,
                    },
                    "tsvSha256": data.sha256[spec.dataset],
                }
                for spec in (PRODUCTS, COUNTRIES)
            ],
            "coverage": coverage(data),
            "unit": "tonnes of gross ore",
            "path": PAYLOAD,
            "bytes": len(raw),
            "sha256": storage.digest(raw),
        }
    )


def _encode(data: Materials) -> bytes:
    return (
        json.dumps(
            data.model_dump(mode="json", by_alias=True), sort_keys=True, separators=(",", ":")
        )
        + "\n"
    ).encode()


def reference(data: Materials, manifest: bytes) -> dict:
    return {
        "edition": data.edition,
        "manifest": str(ACTIVE / MANIFEST),
        "sha256": storage.digest(manifest),
    }


def _read(folder: Path) -> tuple[Materials, bytes, bytes]:
    files = {p.name for p in folder.iterdir()}
    if folder == ACTIVE:
        files.discard("README.md")
    if files != {MANIFEST, PAYLOAD}:
        raise ValueError("Unexpected materials inventory")
    raw = storage.read(folder / PAYLOAD)
    data = Materials.model_validate_json(raw)
    manifest = storage.read(folder / MANIFEST)
    pipeline = Pipeline.model_validate(json.loads(manifest)["pipeline"])
    if folder != ACTIVE and pipeline != _pipeline(pipeline.commit):
        raise ValueError("Candidate transform differs from the local source or recorded commit")
    if raw != _encode(data) or manifest != _manifest(data, raw, pipeline):
        raise ValueError("Materials payload or manifest mismatch")
    if folder == ACTIVE and storage.selection()["active"].get("materials") != reference(
        data, manifest
    ):
        raise ValueError("Invalid active materials reference")
    return data, raw, manifest


def load() -> tuple[str, bytes]:
    data, raw, _ = _read(ACTIVE)
    return data.edition, raw


def _large_change(prior: Cell, current: Cell) -> bool:
    if prior.t is None or current.t is None or prior.t == current.t:
        return False
    return 100 * abs(prior.t - current.t) >= LARGE_REVISION_PERCENT * abs(prior.t)


def _compare(new: Materials, old: Materials) -> dict:
    if new.retrieved < old.retrieved or new.latest < old.latest:
        raise ValueError("Candidate predates the selected edition")
    before, after = dict(_inputs(old)), dict(_inputs(new))
    revised = {}
    large = []
    for key, prior in before.items():
        current = after.get(key)
        if current is None or (prior.t is not None and current.t is None):
            raise ValueError(f"Lost Eurostat coverage for {key}")
        if prior != current:
            revised[key] = {"before": prior.model_dump(), "after": current.model_dump()}
            if _large_change(prior, current):
                large.append(key)
    return {
        "changed": before != after,
        "previousCoverage": coverage(old),
        "coverage": coverage(new),
        "addedCells": len(after) - len(before),
        "revisedCells": len(revised),
        "largeRevisionPercent": LARGE_REVISION_PERCENT,
        "largeRevisions": large,
        "examples": dict(list(revised.items())[:MAX_EXAMPLES]),
        "changedSources": [key for key, value in new.sha256.items() if old.sha256[key] != value],
    }


def validate(folder: Path) -> dict:
    storage.candidate_path(folder)
    data, raw, manifest = _read(folder)
    old, _, prior = _read(ACTIVE)
    return {
        **_compare(data, old),
        "bytes": len(raw) + len(manifest),
        "largest": max(len(raw), len(manifest)),
        "previous": storage.digest(prior),
        "expected": storage.digest(manifest),
    }


def write(folder: Path, data: Materials) -> None:
    raw = _encode(data)
    pipeline = _pipeline(storage.revision())
    storage.replace(folder / PAYLOAD, raw)
    storage.replace(folder / MANIFEST, _manifest(data, raw, pipeline))


def refresh(folder: Path, *, replay: tuple[Path, date] | None = None) -> dict:
    storage.candidate_path(folder)
    if folder.exists():
        raise ValueError("Choose a new candidate directory")
    folder.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder.parent) as tmp:
        work = Path(tmp)
        if replay is None:
            source.acquire(work)
            replay = work, datetime.now(UTC).date()
        stage = work / "candidate"
        write(stage, source.normalize(*replay))
        result = validate(stage)
        stage.replace(folder)
        return result


def promote(folder: Path, previous: str, expected: str) -> bool:
    storage.candidate_path(folder)
    with storage.promotion_lock():
        new, raw, manifest = _read(folder)
        old, prior_raw, prior = _read(ACTIVE)
        if (previous, expected) != (storage.digest(prior), storage.digest(manifest)):
            raise ValueError("Materials changed since review")
        if not _compare(new, old)["changed"]:
            return False
        index = storage.read(storage.INDEX)
        updated = storage.selection(index)
        updated["active"]["materials"] = reference(new, manifest)
        try:
            storage.replace(ACTIVE / PAYLOAD, raw)
            storage.replace(ACTIVE / MANIFEST, manifest)
            storage.replace(storage.INDEX, storage.pretty(updated))
            load()
        except BaseException:
            storage.replace(ACTIVE / PAYLOAD, prior_raw)
            storage.replace(ACTIVE / MANIFEST, prior)
            storage.replace(storage.INDEX, index)
            raise
        return True
