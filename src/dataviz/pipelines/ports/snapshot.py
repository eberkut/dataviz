"""Reproduce the selected maritime edition or review a separate annual candidate."""

import json
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, date, datetime
from functools import cached_property
from pathlib import Path
from tempfile import TemporaryDirectory

from dataviz import storage

from . import source

ACTIVE = Path("data/ports")
PAYLOAD = "ports.json"
MANIFEST = "manifest.json"
FLOOR = 100_000


@dataclass(frozen=True)
class Edition:
    data: source.Ports
    evidence: source.Evidence
    retrieved: date
    pipeline: storage.Pipeline
    urls: dict[str, str]

    @cached_property
    def raw(self) -> bytes:
        return (self.data.model_dump_json() + "\n").encode()

    @cached_property
    def manifest(self) -> bytes:
        counts = Counter(year for port in self.data.ports for year in port.years)
        if (
            self.retrieved > datetime.now(UTC).date()
            or self.retrieved.year <= self.data.through
            or self.evidence.hashes.keys() != source.sources(self.data.through).keys()
            or self.urls.keys() != self.evidence.hashes.keys()
            or any(not url.startswith("https://") for url in self.urls.values())
            or self.evidence.updated.keys() != {str(y) for y in source.tables(self.data.through)}
            or self.evidence.excluded.keys() != counts.keys()
            or any(t.date() > self.retrieved for t in self.evidence.updated.values())
        ):
            raise ValueError("Invalid port provenance")
        raw = self.raw
        return storage.pretty(
            {
                "schemaVersion": 1,
                "edition": self.data.edition,
                "publisher": "Eurostat",
                "terms": "https://ec.europa.eu/eurostat/help/copyright-notice",
                "retrieved": self.retrieved.isoformat(),
                "pipeline": self.pipeline.model_dump(),
                "sources": self.urls,
                "evidence": self.evidence.model_dump(mode="json"),
                "completePortYears": counts,
                "holdout": source.HOLDOUT,
                "unit": "TEU",
                "quarter": ["IN TOTAL", "IN EMPTY", "OUT TOTAL", "OUT EMPTY"],
                "path": PAYLOAD,
                "bytes": len(raw),
                "sha256": storage.digest(raw),
            }
        )

    @cached_property
    def reference(self) -> dict[str, str]:
        return {
            "edition": self.data.edition,
            "manifest": str(ACTIVE / MANIFEST),
            "sha256": storage.digest(self.manifest),
        }

    def write(self, folder: Path) -> None:
        storage.replace(folder / PAYLOAD, self.raw)
        storage.replace(folder / MANIFEST, self.manifest)


def _read(folder: Path) -> Edition:
    files = {path.name for path in folder.iterdir()}
    if folder == ACTIVE:
        files.discard("README.md")
    if files != {MANIFEST, PAYLOAD}:
        raise ValueError("Unexpected ports inventory")
    raw = storage.read(folder / PAYLOAD)
    manifest = storage.read(folder / MANIFEST)
    info = json.loads(manifest)
    data = source.Ports.model_validate_json(raw)
    edition = Edition(
        data,
        source.Evidence.model_validate_json(json.dumps(info["evidence"])),
        date.fromisoformat(info["retrieved"]),
        storage.Pipeline.model_validate(info["pipeline"]),
        info["sources"] if folder == ACTIVE else source.sources(data.through),
    )
    if edition.raw != raw or edition.manifest != manifest:
        raise ValueError("Ports payload or manifest mismatch")
    if folder != ACTIVE:
        edition.pipeline.verify(source.__file__)
    elif storage.selection()["active"].get("ports") != edition.reference:
        raise ValueError("Invalid active ports reference")
    return edition


def load() -> tuple[str, bytes]:
    edition = _read(ACTIVE)
    return edition.data.edition, edition.raw


def _records(data: source.Ports) -> dict[str, source.Year]:
    return {f"{y}/{p.code}": rows for p in data.ports for y, rows in p.years.items()}


def _at_floor(data: source.Ports) -> set[str]:
    return {
        port.code
        for port in data.ports
        if port.code != source.HOLDOUT
        and sum(i + o for i, _, o, _ in port.years.get(str(data.through), [])) >= FLOOR
    }


def _reporters(data: source.Ports, year: int) -> set[str]:
    return {p.code[:2] for p in data.ports if str(year) in p.years}


def _compare(new: Edition, old: Edition) -> dict:
    if new.retrieved < old.retrieved or new.data.through < old.data.through:
        raise ValueError("Candidate predates selected edition")
    before, after = _records(old.data), _records(new.data)
    if missing := before.keys() - after.keys():
        raise ValueError(f"Lost port-year coverage for {min(missing)}")
    prior = _reporters(old.data, old.data.through)
    for year in range(old.data.through + 1, new.data.through + 1):
        reporters = _reporters(new.data, year)
        if absent := prior - reporters - ({"UK"} if year > source.UK_LAST else set()):
            raise ValueError(f"Missing reporting country in {year}: {min(absent)}")
        prior = reporters
    previous_sample, sample = _at_floor(old.data), _at_floor(new.data)
    labels = {p.code: p.name for p in old.data.ports}
    renamed = [p.code for p in new.data.ports if p.code in labels and labels[p.code] != p.name]
    revised = sorted(key for key, rows in before.items() if rows != after[key])
    return {
        "changed": new.data != old.data,
        "previous": old.reference["sha256"],
        "expected": new.reference["sha256"],
        "addedPortYears": sorted(after.keys() - before.keys()),
        "revisedPortYears": revised,
        "renamed": renamed,
        "floor": FLOOR,
        "entered": sorted(sample - previous_sample),
        "left": sorted(previous_sample - sample),
        "flags": new.evidence.flags,
        "previousFlags": old.evidence.flags,
        "excluded": new.evidence.excluded,
        "previousExcluded": old.evidence.excluded,
        "changedSources": [
            k for k, v in new.evidence.hashes.items() if old.evidence.hashes.get(k) != v
        ],
    }


def validate(folder: Path) -> dict:
    storage.candidate_path(folder)
    return _compare(_read(folder), _read(ACTIVE))


def refresh(folder: Path, *, through: int | None = None, archive: Path | None = None) -> dict:
    """Omit the cutoff to replay the active inputs exactly."""
    storage.candidate_path(folder)
    if folder.exists():
        raise ValueError("Choose a new candidate directory")
    folder.parent.mkdir(parents=True, exist_ok=True)
    old = _read(ACTIVE)
    with TemporaryDirectory(dir=folder.parent) as tmp:
        work = Path(tmp)
        inputs = archive or work / "inputs"
        if through is None:
            data, evidence = source.normalize(inputs, old.data.through, old.evidence.hashes)
            if data != old.data or evidence != old.evidence:
                raise ValueError("Replay does not reproduce the selected edition")
            retrieved = old.retrieved
        else:
            source.acquire(inputs, through)
            data, evidence = source.normalize(inputs, through)
            retrieved = datetime.now(UTC).date()
        pipeline = storage.Pipeline.record(source.__file__, storage.revision())
        stage = work / "candidate"
        Edition(data, evidence, retrieved, pipeline, source.sources(data.through)).write(stage)
        report = validate(stage)
        stage.replace(folder)
        return report


def promote(folder: Path, previous: str, expected: str) -> bool:
    storage.candidate_path(folder)
    with storage.promotion_lock():
        new, old = _read(folder), _read(ACTIVE)
        report = _compare(new, old)
        if (previous, expected) != (report["previous"], report["expected"]):
            raise ValueError("Ports changed since review")
        if not report["changed"]:
            return False
        with storage.install(
            "ports",
            new.reference,
            {
                ACTIVE / PAYLOAD: (old.raw, new.raw),
                ACTIVE / MANIFEST: (old.manifest, new.manifest),
            },
        ):
            load()
        return True
