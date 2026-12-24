"""Six-minute observations on a fixed grid of interval ends, 2006 through 2025."""

import gzip
from datetime import UTC, date, datetime, timedelta
from itertools import pairwise
from typing import TYPE_CHECKING
from zoneinfo import ZoneInfo

import numpy as np

from dataviz.pipelines.weather.contract import END, START

if TYPE_CHECKING:
    from pathlib import Path

    import duckdb

DAYS = (END - START).days
SLOTS = DAYS * 240
PROVISIONAL = 3
MIN_YEARS = 10
MIN_SHARE = 0.8
HEADER = b"NUM_POSTE;NOM_USUEL;LAT;LON;ALTI;AAAAMMJJHHMN;RR;QRR"
DATES = [START + timedelta(days=i) for i in range(DAYS)]
MONTHS = np.array([(d.year - START.year) * 12 + d.month - 1 for d in DATES])
JANUARY = np.array([d.month == 1 and 10 <= d.day <= 16 for d in DATES])  # noqa: PLR2004
PARIS = ZoneInfo("Europe/Paris")


def _first(d: date) -> int:
    # First interval ends at 09:06 local. Transitions in Paris precede this window.
    hour = datetime(d.year, d.month, d.day, 9, tzinfo=PARIS).astimezone(UTC).hour
    return (d - START).days * 240 + 10 * hour + 1


DAYTIME = np.array([_first(d) for d in DATES])[:, None] + np.arange(90)


def ingest(
    db: duckdb.DuckDBPyConnection, path: Path, period: str
) -> tuple[int, int, int, list[str]]:
    """Parse one partition in order. Spill projected values to the temporary database."""
    with gzip.open(path) as stream:
        if stream.readline(256).rstrip() != HEADER:
            raise ValueError("Unexpected six-minute columns")
    low, high = map(int, period.split("-"))
    db.execute(
        """
        CREATE OR REPLACE TEMP TABLE part AS
        WITH parsed AS (
          SELECT NUM_POSTE AS id, NOM_USUEL AS label, LAT::DOUBLE AS lat, LON::DOUBLE AS lon,
                 ALTI::DOUBLE AS elevation,
                 strptime(AAAAMMJJHHMN, '%Y%m%d%H%M') AS stamp,
                 try_cast(RR AS DOUBLE) AS rain, QRR,
                 hash(RR, QRR, LAT, LON, ALTI, NOM_USUEL) AS fingerprint,
                 regexp_full_match(AAAAMMJJHHMN, '[0-9]{12}') AS digits
          FROM read_csv(?, header=true, delim=';', all_varchar=true, parallel=false,
                        compression='gzip', quote='', escape='', auto_detect=false,
                        columns={'NUM_POSTE':'VARCHAR','NOM_USUEL':'VARCHAR','LAT':'VARCHAR',
                        'LON':'VARCHAR','ALTI':'VARCHAR','AAAAMMJJHHMN':'VARCHAR',
                        'RR':'VARCHAR','QRR':'VARCHAR'})
        )
        SELECT CASE WHEN regexp_full_match(id, '[0-9]{8}') AND digits
                    AND year(stamp) BETWEEN ? AND ? AND minute(stamp)%6=0
                    AND lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180
                    AND isfinite(elevation) AND label IS NOT NULL
                    THEN id ELSE error('Invalid station or timestamp') END AS station,
               label, lat, lon, elevation, fingerprint,
               (date_diff('minute', DATE '2006-01-01', stamp)//6)::INTEGER AS slot,
               (CASE WHEN isfinite(rain) AND rain >= 0 AND QRR IN ('0','1','9')
                     THEN 1 + (rain>0)::INT + 2*(QRR='9')::INT ELSE 0 END)::UTINYINT AS status
        FROM parsed
        """,
        [str(path), low, high],
    )
    [(rows, scoped, usable, ids)] = db.execute(
        """
        WITH marked AS (SELECT *, slot >= 0 AND slot < ? AS included FROM part)
        SELECT count(*), countif(included), countif(included AND status > 0),
               list(DISTINCT station ORDER BY station) FILTER (included)
        FROM marked
        """,
        [SLOTS],
    ).fetchall()
    if not rows:
        raise ValueError("Empty weather partition")
    db.execute("INSERT INTO readings SELECT * FROM part WHERE slot >= 0 AND slot < ?", [SLOTS])
    db.execute("DROP TABLE part")
    return int(rows), int(scoped), int(usable), list(map(str, ids or []))


def locations(db: duckdb.DuckDBPyConnection, station: str) -> list[tuple]:
    """Record each run of equal metadata, retaining returns to a previous site."""
    # Most stations have one site. Avoid sorting millions of rows in that case.
    sites = db.execute(
        """
        SELECT label, lat, lon, elevation, min(slot), max(slot)
        FROM readings WHERE station=? GROUP BY ALL
        """,
        [station],
    ).fetchall()
    if len(sites) == 1:
        return sites
    return db.execute(
        """
        WITH ordered AS (
            SELECT slot, label, lat, lon, elevation, lag(slot) OVER w AS previous_slot,
                   lag((label, lat, lon, elevation)) OVER w AS previous_site
            FROM readings WHERE station=?
            WINDOW w AS (ORDER BY slot, label, lat, lon, elevation)
        ), changes AS (
            SELECT *, max(slot) OVER () AS last_slot
            FROM ordered
            QUALIFY previous_site IS DISTINCT FROM (label, lat, lon, elevation)
        )
        SELECT label, lat, lon, elevation, slot,
               coalesce(lead(previous_slot) OVER w, last_slot)
        FROM changes
        WINDOW w AS (ORDER BY slot, label, lat, lon, elevation)
        ORDER BY slot, label, lat, lon, elevation
        """,
        [station],
    ).fetchall()


def location_changes(locations: list) -> dict:
    """Identify metadata changes without interpreting them as physical moves."""
    return {
        "labelOnly": [b[4] for a, b in pairwise(locations) if a[1:4] == b[1:4]],
        "position": [b[4] for a, b in pairwise(locations) if a[1:4] != b[1:4]],
        "ambiguous": [b[4] for a, b in pairwise(locations) if a[5] >= b[4]],
    }


def support(stations: list[dict]) -> dict:
    """Summarize observed support separately from missing archive partitions."""
    monthly = np.array([s["knownByMonth"] for s in stations])
    annual = monthly.sum(axis=0).reshape(-1, 12).sum(axis=1)
    expected = np.bincount(MONTHS) * 240
    best = monthly.max(axis=0)
    return {
        "knownByYear": annual.tolist(),
        "emptyYears": (START.year + np.flatnonzero(annual == 0)).tolist(),
        "emptyMonths": int(np.count_nonzero(best == 0)),
        "partialMonths": int(np.count_nonzero((best > 0) & (best < expected))),
        "recentGap": bool(monthly[:, -12:].sum(axis=1).max() < MIN_SHARE * expected[-12:].sum()),
    }


def comparable(complete: np.ndarray, months: np.ndarray) -> bool:
    """Apply both thresholds to the chosen dates, including shared or leap-day samples."""
    years = np.unique(months[complete] // 12)
    return len(years) >= MIN_YEARS and bool(complete.mean() >= MIN_SHARE)


def series(db: duckdb.DuckDBPyConnection, station: str) -> tuple[np.ndarray, dict]:
    """Quarantine an entire interval when two records disagree, even within a wet bin."""
    raw = db.execute(
        "SELECT slot, status, fingerprint FROM readings WHERE station=? ORDER BY slot, fingerprint",
        [station],
    ).fetchnumpy()
    slots = raw["slot"]
    same = slots[1:] == slots[:-1]
    values = np.zeros(SLOTS, dtype=np.uint8)
    values[slots] = raw["status"]
    # Source partitions cover whole years. Bound the evidence even when a
    # publisher repeats an entire station history.
    matches = raw["fingerprint"][1:] == raw["fingerprint"][:-1]
    duplicates = slots[1:][same & matches]
    differences = slots[1:][same & ~matches]
    conflicts = np.unique(differences)
    values[conflicts] = 0
    repeated = []
    if same.any():
        for year in range(START.year, END.year):
            start = (date(year, 1, 1) - START).days * 240
            end = (date(year + 1, 1, 1) - START).days * 240
            copies = int(duplicates.searchsorted(end) - duplicates.searchsorted(start))
            clashes = int(conflicts.searchsorted(end) - conflicts.searchsorted(start))
            if copies or clashes:
                first, stop = slots.searchsorted([start, end])
                usable = np.count_nonzero(raw["status"][first:stop])
                # Each change of fingerprint adds one distinct record to a conflicting slot.
                changes = int(differences.searchsorted(end) - differences.searchsorted(start))
                repeated.append(
                    {
                        "year": year,
                        "duplicates": copies,
                        "conflicts": clashes,
                        "conflictingRecords": clashes + changes,
                        "discarded": int(usable - np.count_nonzero(values[start:end])),
                    }
                )
    return values, {
        "duplicates": len(duplicates),
        "conflicts": len(conflicts),
        "repeated": repeated,
        "firstSlot": int(slots[0]),
        "lastSlot": int(slots[-1]),
    }


def coverage(values: np.ndarray, *, metropolitan: bool) -> dict:
    known = int(np.count_nonzero(values))
    provisional = int(np.count_nonzero(values >= PROVISIONAL))
    result = {
        "known": known,
        "provisional": provisional,
        "knownByMonth": np.bincount(
            MONTHS, weights=np.count_nonzero(values.reshape(DAYS, 240), axis=1)
        )
        .astype(int)
        .tolist(),
        "eligible": False,
    }
    if not metropolitan:
        return result | {"exclusion": "FU unverified"}
    days = values[DAYTIME]
    complete = days.all(axis=1)
    strict = complete & (days < PROVISIONAL).all(axis=1)
    monthly = np.bincount(MONTHS[complete], minlength=240)
    eligible = comparable(complete, MONTHS)
    return result | {
        "completeDays": int(complete.sum()),
        "strictDays": int(strict.sum()),
        "completeByMonth": monthly.tolist(),
        "eligible": bool(eligible),
        "exclusion": None if eligible else "sparse daytime coverage",
    }


def january(values: np.ndarray, *, strict: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """Evaluate every 3-hour window for 10 to 16 January on identical complete days."""
    days = values[DAYTIME[JANUARY]]
    complete = days.all(axis=1)
    if strict:
        complete &= (days < PROVISIONAL).all(axis=1)
    wet = ((days % 2) == 0).cumsum(axis=1)
    sums = np.pad(wet, ((0, 0), (1, 0)))
    dry = sums[:, 30:] == sums[:, :-30]
    return complete, np.column_stack((dry[:, 10], dry[:, :21].any(1), dry.any(1)))


def counts(complete: np.ndarray, opportunities: np.ndarray) -> list[int]:
    return [*opportunities[complete].sum(axis=0).tolist(), int(complete.sum())]
