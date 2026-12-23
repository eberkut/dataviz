"""Reconcile downloaded groups with the same inventory before measuring national coverage."""

import gzip
import json
import re
from collections import Counter
from datetime import date
from typing import TYPE_CHECKING

import numpy as np

from dataviz import storage
from dataviz.pipelines.weather import batch, evidence, source
from dataviz.pipelines.weather import observations as obs

if TYPE_CHECKING:
    from pathlib import Path


def _yearly(grids: dict[str, np.ndarray]) -> list[int]:
    """Estimate independent group-year chunks including the station keys."""
    sizes = []
    for year in range(obs.START.year, obs.END.year):
        first, stop = YEAR_BOUNDS[year]
        chunk = bytearray()
        for station, values in sorted(grids.items()):
            segment = values[first:stop]
            if segment.any():
                chunk.extend(station.encode("ascii"))
                chunk.extend(segment.tobytes())
        sizes.append(len(gzip.compress(chunk, compresslevel=6, mtime=0)))
    return sizes


YEAR_BOUNDS = {
    year: ((date(year, 1, 1) - obs.START).days * 240, (date(year + 1, 1, 1) - obs.START).days * 240)
    for year in range(obs.START.year, obs.END.year)
}


def _verify(group: dict, directory: Path) -> dict[str, np.ndarray]:
    grids = {}
    code = group["code"]
    metro = len(code) == batch.METRO_WIDTH
    for station in group["stations"]:
        key = station["id"]
        if not re.fullmatch(r"[0-9]{8}", key) or key in grids:
            raise ValueError("Invalid or duplicate station")
        grid = batch.decode(directory / f"{code}-{key}.bin", station)
        if not obs.coverage(grid, metropolitan=metro).items() <= station.items():
            raise ValueError("Station coverage mismatch")
        # Unknown slots may bracket or separate runs. Every known slot needs a site.
        start = 0
        for location in station["locations"]:
            if location[4] == start - 1 and grid[location[4]]:
                raise ValueError("Known reading shared by two locations")
            if grid[start : location[4]].any():
                raise ValueError("Known readings outside location runs")
            start = location[5] + 1
        if grid[start:].any():
            raise ValueError("Known readings after last location")
        grids[key] = grid
    if not grids:
        raise ValueError("Empty group")
    return grids


def collect(inventory: Path, groups: Path, *, smoke_only: bool) -> dict:
    raw = storage.read(inventory)
    data = json.loads(raw)
    expected = source.SMOKE if smoke_only else data["groups"]
    if not expected or sorted(f.stem for f in groups.glob("*.json")) != sorted(expected):
        raise ValueError("Group set differs from requested inventory")
    results = []
    samples = {}
    strict = {}
    statuses = {}
    stations = {}
    binaries = set()
    for code in expected:
        contents = storage.read(groups / f"{code}.json")
        group = evidence.Group.model_validate_json(contents).model_dump(mode="json", by_alias=True)
        records = [r for r in data["resources"] if r["code"] == code]
        if (
            group["inventory"] != storage.digest(raw)
            or group["version"] != batch.VERSION
            or group["grid"] != batch.GRID
            or group["basis"] != ("UTC" if len(code) == batch.METRO_WIDTH else "FU")
            or group["code"] != code
            or [s["id"] for s in group["sources"]] != [r["id"] for r in records]
        ):
            raise ValueError("Invalid group manifest")
        grids = _verify(group, groups)
        if grids.keys() & stations.keys():
            raise ValueError("Station appears in several groups")
        evidence.verify(group, records)
        stations.update({s["id"]: s for s in group["stations"]})
        binaries.update(f"{code}-{key}.bin" for key in grids)
        for key in grids.keys() & batch.REFERENCES.keys():
            samples[key] = obs.january(grids[key])
            strict[key] = obs.counts(*obs.january(grids[key], strict=True))
            statuses[key] = np.bincount(
                grids[key][obs.DAYTIME[obs.JANUARY]].ravel(), minlength=batch.MAX_STATUS + 1
            ).tolist()
        group["annualBytes"] = _yearly(grids)
        group["eligibleCount"] = sum(s["eligible"] for s in group["stations"])
        group["support"] = obs.support(group["stations"])
        results.append(group)
    if {p.name for p in groups.glob("*.bin")} != binaries:
        raise ValueError("Unexpected station files")
    reference = {key: obs.counts(*pair) for key, pair in samples.items()}
    if reference != batch.REFERENCES:
        raise ValueError(f"Reference counts changed: {reference}")
    common = np.logical_and.reduce([pair[0] for pair in samples.values()])
    sizes = [item["bytes"] for item in stations.values()]
    p50, p95 = np.percentile(sizes, [50, 95], method="higher")
    annual = np.sum([group["annualBytes"] for group in results], axis=0)
    return {
        "groups": results,
        "groupCount": len(results),
        "expectedSlotsByMonth": (np.bincount(obs.MONTHS) * 240).tolist(),
        "missingYears": {c: data["missingYears"][c] for c in expected if data["missingYears"][c]},
        "peakRSSKiB": max(g["peakRSSKiB"] for g in results),
        "sampledPeakScratchBytes": max(g["sampledPeakScratchBytes"] for g in results),
        "statuses": {
            key: sum(s[key] for s in stations.values())
            for key in ("known", "provisional", "duplicates", "conflicts")
        },
        "stationCount": len(sizes),
        "eligibleCount": sum(g["eligibleCount"] for g in results),
        "exclusions": Counter(s["exclusion"] for s in stations.values() if s["exclusion"]),
        "payloadBytes": {"p50": int(p50), "p95": int(p95), "max": max(sizes), "total": sum(sizes)},
        "reference": reference,
        "strictReference": strict,
        "referenceStatusCounts": statuses,
        "referenceEligible": {
            key: obs.comparable(pair[0], obs.MONTHS[obs.JANUARY]) for key, pair in samples.items()
        },
        "commonEligible": obs.comparable(common, obs.MONTHS[obs.JANUARY]),
        "common": {key: obs.counts(common, pair[1]) for key, pair in samples.items()},
        "sourceBytes": sum(s["bytes"] for g in results for s in g["sources"]),
        "unverifiedSources": [
            s["id"] for g in results for s in g["sources"] if s["binding"] == "unverified"
        ],
        "processingMinutes": sum(g["seconds"] for g in results) / 60,
        "snapshotBytes": int(annual.sum()),
        "annualBytes": annual.tolist(),
        "rollover": {
            "from": "2006-2024",
            "to": "2007-2025",
            "reusedBytes": int(annual[1:-1].sum()),
            "addedBytes": int(annual[-1]),
        },
    }
