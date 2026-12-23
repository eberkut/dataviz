"""Validate the RNM contract and select a complete local edition."""

import json
import re
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from dataviz.storage import (
    INDEX,
    candidate_path,
    digest,
    pretty,
    promotion_lock,
    read,
    replace,
    revision,
    selection,
)

from . import source as prices

METHOD_VERSION = 1
MIN_PAIRS = 10
HIGH_PRICE = 10_000
ROW_LIMIT = 20
JUNE = 6
ACTIVE = INDEX.parent / "prices"

PAYLOAD = "prices.json"
MANIFEST = "manifest.json"
type Cents = Annotated[int, Field(gt=0)] | None
type Digest = Annotated[str, Field(pattern="^[a-f0-9]{64}$")]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Source(Contract):
    market: Literal["2502", "2503"]
    url: Literal["https://rnm.franceagrimer.fr/prix"]
    last_date: str = Field(alias="lastDate")
    sha256: Digest


class Series(Contract):
    key: str
    label: str
    name: str
    market: str
    values: list[tuple[Cents, Cents]]

    @property
    def pairs(self) -> int:
        return sum(None not in pair for pair in self.values)


class Snapshot(Contract):
    edition: str
    retrieved: date
    weeks: list[date] = Field(min_length=1)
    series: list[Series]
    sources: list[Source]

    @model_validator(mode="after")
    def consistent(self) -> Self:
        if any(day != prices.START + i * prices.WEEK for i, day in enumerate(self.weeks)):
            raise ValueError("Discontinuous survey calendar")
        if self.retrieved > datetime.now(UTC).date():
            raise ValueError("Future retrieval date")
        # RNM dates its completed week on Monday. It can already be Monday
        # in Paris while the retrieval date in UTC is still Sunday.
        cutoff = self.weeks[-1] + timedelta(days=4)
        if cutoff > self.retrieved + timedelta(days=1):
            raise ValueError("Survey ends after retrieval")
        if [s.key for s in self.series] != list(prices.SERIES):
            raise ValueError("Changed, duplicate or missing series")
        for s in self.series:
            if (s.market, s.label, s.name) != prices.SERIES[s.key] or len(s.values) != len(
                self.weeks
            ):
                raise ValueError("Inconsistent series metadata or length")
        dates = [cutoff - i * prices.WEEK for i in range(0, len(self.weeks), prices.WINDOW)]
        expected = [(m, d.strftime("%d-%m-%y")) for m in ("2502", "2503") for d in reversed(dates)]
        if [(s.market, s.last_date) for s in self.sources] != expected:
            raise ValueError("Incomplete source inventory")
        return self

    def analytical_digest(self) -> str:
        """Fingerprint dated quotes, including weeks with only one origin."""
        quotes = {
            s.key: [
                (str(day), pair)
                for day, pair in zip(self.weeks, s.values, strict=True)
                if pair != (None, None)
            ]
            for s in self.series
        }
        return digest(prices.encode({"methodVersion": METHOD_VERSION, "quotes": quotes}))

    def coverage(self) -> dict[str, int]:
        return {s.key: s.pairs for s in self.series}


def parse(raw: bytes, *, fixtures: bool = False) -> Snapshot:
    snapshot = Snapshot.model_validate_json(raw)
    if raw != prices.encode(snapshot.model_dump(mode="json", by_alias=True)):
        raise ValueError("Noncanonical price payload")
    expected = "fixtures" if fixtures else snapshot.weeks[-1].strftime("%G-W%V")
    if snapshot.edition != expected or (
        not fixtures and min(snapshot.coverage().values()) < MIN_PAIRS
    ):
        raise ValueError("Invalid edition or insufficient production coverage")
    return snapshot


def metadata(s: Snapshot, raw: bytes, pipeline: dict) -> bytes:
    return pretty(
        {
            "schemaVersion": 1,
            "methodVersion": METHOD_VERSION,
            "edition": s.edition,
            "publisher": "FranceAgriMer / RNM, Détail GMS",
            "terms": "https://rnm.franceagrimer.fr/rnm/infolegal.shtml",
            "request": "POST HEBDO=1, MARCHE=market, LASTDATE=lastDate",
            "retrieved": s.retrieved.isoformat(),
            "start": str(s.weeks[0]),
            "end": str(s.weeks[-1]),
            "weeks": len(s.weeks),
            "pairs": s.coverage(),
            "pipeline": pipeline,
            "path": PAYLOAD,
            "unit": "EUR cents/kg incl. VAT",
            "bytes": len(raw),
            "sha256": digest(raw),
        }
    )


def reference(s: Snapshot, manifest: bytes) -> dict:
    return {"edition": s.edition, "manifest": str(ACTIVE / MANIFEST), "sha256": digest(manifest)}


def load(folder: Path = ACTIVE) -> tuple[Snapshot, bytes, bytes]:
    files = {p.name for p in folder.iterdir()}
    if folder == ACTIVE:
        files.discard("README.md")
    if files != {MANIFEST, PAYLOAD}:
        raise ValueError("Unexpected dataset inventory")
    raw = read(folder / PAYLOAD)
    s = parse(raw)
    manifest = read(folder / MANIFEST)
    pipeline = json.loads(manifest)["pipeline"]
    if (
        set(pipeline) != {"commit", "sha256"}
        or not re.fullmatch("[a-f0-9]{64}", pipeline["sha256"])
        or (pipeline["commit"] is not None and not re.fullmatch("[a-f0-9]{40}", pipeline["commit"]))
    ):
        raise ValueError("Invalid pipeline identity")
    if manifest != metadata(s, raw, pipeline):
        raise ValueError("Manifest mismatch")
    if folder == ACTIVE:
        index = selection()
        if index["active"].get("prices") != reference(s, manifest):
            raise ValueError("Invalid active snapshot reference")
    return s, raw, manifest


def describe(raw: bytes) -> bytes:
    return metadata(
        parse(raw),
        raw,
        {"commit": revision(), "sha256": digest(Path(prices.__file__).read_bytes())},
    )


def _observations(snapshot: Snapshot) -> dict[str, str]:
    """Last Thursday with a selected quote of either origin per market."""
    latest: dict[str, str] = {}
    for series in snapshot.series:
        for day, pair in zip(reversed(snapshot.weeks), reversed(series.values), strict=True):
            if pair != (None, None):
                latest[series.market] = max(latest.get(series.market, ""), str(day))
                break
    return latest


def _june(snapshot: Snapshot) -> dict[str, dict[str, str]]:
    by_key = {s.key: s.values for s in snapshot.series}

    def values(pack: str) -> list[prices.Pair]:
        return [
            list(pair)
            for day, pair in zip(snapshot.weeks, by_key[f"courgette-{pack}"], strict=True)
            if day.month == JUNE
        ]

    loose, net = values("vrac"), values("filet")

    def fraction(
        rows: list[prices.Pair], premium: int, other: list[prices.Pair] | None = None
    ) -> str:
        yes, total = prices.counts(rows, premium, other)
        return f"{yes}/{total}"

    result = {}
    for premium in (0, 25):
        result[f"matched{premium}"] = {
            "vrac": fraction(loose, premium, net),
            "filet": fraction(net, premium, loose),
        }
        result[f"independent{premium}"] = {
            "vrac": fraction(loose, premium),
            "filet": fraction(net, premium),
        }
    return result


def _origin_coverage(weeks: list[date], current: Series, prior: Series) -> dict:
    """Track quote loss even when the number of comparable pairs stays constant."""
    result = {}
    for position, origin in enumerate(("france", "imports")):
        quoted = [pair[position] is not None for pair in current.values]
        previous = sum(pair[position] is not None for pair in prior.values[-prices.WINDOW :])
        # Every alignment can become a full export as the endpoint advances.
        count = minimum = sum(quoted[: prices.WINDOW])
        for i in range(prices.WINDOW, len(quoted)):
            count += quoted[i] - quoted[i - prices.WINDOW]
            minimum = min(minimum, count)
        result[origin] = {
            "previous52": previous,
            "latest52": count,
            "minimum52": minimum,
            "lastQuote": next(
                (
                    str(day)
                    for day, present in zip(reversed(weeks), reversed(quoted), strict=True)
                    if present
                ),
                None,
            ),
        }
    return result


def compare(new: Snapshot, old: Snapshot) -> dict:
    if new.weeks[-1] < old.weeks[-1] or new.retrieved < old.retrieved:
        raise ValueError("Candidate predates active snapshot")
    before_digest = old.analytical_digest()
    after_digest = new.analytical_digest()
    changes = {}
    revised_rows = []
    declines = []
    latest = _observations(new)
    end = str(new.weeks[-1])
    prior_end = str(old.weeks[-1])
    for current, prior in zip(new.series, old.series, strict=True):
        if current.pairs < prior.pairs * 0.9:
            raise ValueError(f"Coverage loss above 10% for {current.key}")
        revised = 0
        for day, before, after in zip(old.weeks, prior.values, current.values, strict=False):
            if before != after:
                revised += 1
                if len(revised_rows) < ROW_LIMIT:
                    revised_rows.append(
                        {
                            "key": current.key,
                            "week": str(day),
                            "before": list(before),
                            "after": list(after),
                        }
                    )
        origins = _origin_coverage(new.weeks, current, prior)
        for origin, counts in origins.items():
            delta = counts["latest52"] - counts["previous52"]
            if delta < 0:
                declines.append({"key": current.key, "origin": origin, "delta": delta})
        changes[current.key] = {
            "pairs": current.pairs,
            "origins": origins,
            "delta": current.pairs - prior.pairs,
            "revised": revised,
            "above100EUR": sum(
                x > HIGH_PRICE for pair in current.values for x in pair if x is not None
            ),
        }
    return {
        "edition": new.edition,
        "start": str(new.weeks[0]),
        "end": end,
        "calendarExtended": end > prior_end,
        "latestObservation": latest,
        "pendingMarkets": sorted(m for m, d in latest.items() if d < end),
        "coverageWindows": {
            name: {
                "edition": snapshot.edition,
                "start": str(snapshot.weeks[-prices.WINDOW :][0]),
                "end": str(snapshot.weeks[-1]),
            }
            for name, snapshot in (("previous52", old), ("latest52", new))
        },
        "decliningOrigins": declines,
        "revisedRows": revised_rows,
        "june": {"before": _june(old), "after": _june(new)},
        "analyticalSha256": {"before": before_digest, "after": after_digest},
        "changed": before_digest != after_digest,
        "series": changes,
    }


def validate(folder: Path) -> dict:
    candidate_path(folder)
    new, raw, manifest = load(folder)
    old, _, prior = load()
    return dict(
        compare(new, old),
        bytes=len(raw) + len(manifest),
        largest=len(raw),
        previous=digest(prior),
        candidate=digest(manifest),
    )


def refresh(folder: Path) -> dict:
    candidate_path(folder)
    folder.parent.mkdir(exist_ok=True, parents=True)
    existing = folder.exists() and any(folder.iterdir())
    if existing:
        load(folder)
    with TemporaryDirectory(dir=folder.parent) as tmp:
        stage = Path(tmp)
        prices.refresh(stage)
        raw = read(stage / PAYLOAD)
        (stage / MANIFEST).write_bytes(describe(raw))
        result = validate(stage)
        if not existing:
            stage.replace(folder)
            return result
        # The manifest is installed last. Keep the old payload on the same
        # filesystem so recovery needs no extra disk space on a failed write.
        backup = stage / "previous"
        backup.write_bytes(read(folder / PAYLOAD))
        replace(folder / PAYLOAD, raw)
        try:
            replace(folder / MANIFEST, read(stage / MANIFEST))
        except BaseException:
            backup.replace(folder / PAYLOAD)
            raise
        return result


def promote(folder: Path, previous: str, candidate: str) -> bool:
    candidate_path(folder)
    with promotion_lock():
        new, raw, manifest = load(folder)
        old, prior_raw, prior = load()
        if (previous, candidate) != (digest(prior), digest(manifest)):
            raise ValueError("Snapshot changed since review")
        if not compare(new, old)["changed"]:
            return False
        index = read(INDEX)
        updated = selection(index)
        updated["active"]["prices"] = reference(new, manifest)
        try:
            replace(ACTIVE / PAYLOAD, raw)
            replace(ACTIVE / MANIFEST, manifest)
            replace(INDEX, pretty(updated))
            load()
        except BaseException:
            replace(ACTIVE / PAYLOAD, prior_raw)
            replace(ACTIVE / MANIFEST, prior)
            replace(INDEX, index)
            raise
        return True
