"""Independent checks against hourly totals and UTC SYNOP temperatures."""

from typing import TYPE_CHECKING

import duckdb

if TYPE_CHECKING:
    from pathlib import Path


def rainfall(hourly: Path, minutes: Path, stations: list[str]) -> list[tuple]:
    """Compare wet hours on common support for both possible six-minute conventions."""
    with duckdb.connect(config={"threads": 1, "memory_limit": "1GB"}) as db:
        return db.execute(
            """
            WITH samples AS (
                SELECT NUM_POSTE AS station,
                       strptime(AAAAMMJJHHMN, '%Y%m%d%H%M') AS stamp,
                       RR::DECIMAL(8,2) AS mm
                FROM read_csv(?, delim=';', all_varchar=true, parallel=false)
                WHERE NUM_POSTE IN (SELECT unnest(?))
                  AND QRR IN ('0','1','9') AND RR::DECIMAL(8,2) >= 0
            ), bins AS (
                SELECT station, date_trunc('hour', stamp) AS boundary,
                       sum(mm) FILTER (minute(stamp) > 0) AS interior,
                       max(mm) FILTER (minute(stamp) = 0) AS edge,
                       countif(minute(stamp) = 0) AS edges,
                       count(*) AS slots, count(DISTINCT stamp) AS unique_slots
                FROM samples
                WHERE minute(stamp) % 6 = 0
                GROUP BY station, boundary
            ), totals AS (
                SELECT b.station, b.boundary AS stamp, a.interior+b.edge AS ending,
                       a.interior+a.edge AS starting
                FROM bins a JOIN bins b
                  ON a.station=b.station AND a.boundary + INTERVAL 1 HOUR = b.boundary
                WHERE a.slots = 10 AND a.unique_slots = 10 AND b.edges = 1
            ), hours AS (
                SELECT NUM_POSTE AS station, strptime(AAAAMMJJHH, '%Y%m%d%H') AS stamp,
                       RR1::DECIMAL(8,2) AS wet
                FROM read_csv(?, delim=';', all_varchar=true, parallel=false)
                WHERE NUM_POSTE IN (SELECT unnest(?))
                  AND QRR1 IN ('0','1','9') AND RR1::DECIMAL(8,2) > 0
                QUALIFY count(*) OVER (PARTITION BY station, stamp) = 1
            )
            SELECT station, count(*), countif(ending = wet), countif(starting = wet),
                   countif(abs(ending - wet) = 0.1), max(abs(ending - wet))
            FROM hours JOIN totals USING (station, stamp)
            GROUP BY station ORDER BY station
            """,
            [str(minutes), stations, str(hourly), stations],
        ).fetchall()


def offsets(hourly: Path, synop: Path) -> list[tuple]:
    """Rank hourly clock offsets by exact temperature matches at colocated stations."""
    with duckdb.connect(config={"threads": 1, "memory_limit": "1GB"}) as db:
        return db.execute(
            """
            WITH utc AS (
                SELECT lat::DOUBLE AS latitude, lon::DOUBLE AS longitude,
                       geo_id_wmo AS wmo, strptime(validity_time, '%Y-%m-%dT%H:%M:%SZ') AS stamp,
                       t::DECIMAL(8,2) - 273.15 AS temperature
                FROM read_csv(?, delim=';', all_varchar=true, parallel=false)
                WHERE t IS NOT NULL AND substr(validity_time,6,2) IN ('01','07')
            ), observed AS (
                SELECT NUM_POSTE AS station, LAT::DOUBLE AS latitude, LON::DOUBLE AS longitude,
                       strptime(AAAAMMJJHH, '%Y%m%d%H') AS local_stamp, T::DECIMAL(8,2) AS temp
                FROM read_csv(?, delim=';', all_varchar=true, parallel=false)
                WHERE QT IN ('0','1','9') AND T IS NOT NULL
            ), candidates AS (
                SELECT station, wmo, month(stamp) AS season,
                       date_diff('hour', stamp, local_stamp) AS delta,
                       count(*) AS samples, countif(temp = temperature) AS matches
                FROM utc JOIN observed USING (latitude, longitude)
                WHERE local_stamp BETWEEN stamp - INTERVAL 12 HOUR AND stamp + INTERVAL 14 HOUR
                GROUP BY ALL
            )
            SELECT * FROM candidates
            QUALIFY row_number() OVER (PARTITION BY station, wmo, season
                                       ORDER BY matches DESC, delta) <= 2
            ORDER BY station, wmo, season, matches DESC, delta
            """,
            [str(synop), str(hourly)],
        ).fetchall()


def pacific_offsets(hourly: Path, station: str, archive: Path) -> list[tuple]:
    """Cross-check a named station against an independently selected NOAA hourly file."""
    with duckdb.connect(config={"threads": 1, "memory_limit": "1GB"}) as db:
        return db.execute(
            """
            WITH external AS (
                SELECT DATE::TIMESTAMP AS utc_stamp,
                       split_part(TMP, ',', 1)::INT AS tenths
                FROM read_csv(?, all_varchar=true)
                WHERE REPORT_TYPE = 'FM-12' AND substr(DATE, 6, 2) IN ('01', '07')
                  AND split_part(TMP, ',', 2) IN ('1','5') AND NOT starts_with(TMP, '+9999')
            ), samples AS (
                SELECT strptime(AAAAMMJJHH, '%Y%m%d%H') AS local_stamp, T::DECIMAL(8,2) AS temp
                FROM read_csv(?, delim=';', all_varchar=true, parallel=false)
                WHERE NUM_POSTE=? AND QT IN ('0','1','9') AND T IS NOT NULL
            ), candidates AS (
                SELECT month(utc_stamp) AS season, shift, count(*) AS samples,
                       countif(temp * 10 = tenths) AS matches
                FROM external CROSS JOIN range(-720, 841, 30) AS shifts(shift)
                JOIN samples ON local_stamp = utc_stamp + shift * INTERVAL 1 MINUTE
                GROUP BY ALL
            )
            SELECT * FROM candidates
            QUALIFY row_number() OVER (PARTITION BY season ORDER BY matches DESC, shift) <= 2
            ORDER BY season, matches DESC, shift
            """,
            [str(archive), str(hourly), station],
        ).fetchall()
