"""Audit observed support and location history."""

import gzip

import duckdb
import numpy as np

from dataviz.pipelines.weather import observations as obs


def test_location_returns_and_conflicting_sites():
    with duckdb.connect() as db:
        db.execute("""CREATE TABLE readings AS SELECT * FROM (VALUES
            ('01111001',0,'A',41,2,57), ('01111001',1,'A',41,2,57),
            ('01111001',2,'B',41,2,53), ('01111001',3,'A',41,2,57),
            ('01111001',4,'C',41,2,57), ('01111001',4,'D',42,2,57))
            t(station,slot,label,lat,lon,elevation)""")
        sites = obs.locations(db, "01111001")
        db.execute("DELETE FROM readings WHERE slot > 1")
        assert obs.locations(db, "01111001") == [("A", 41, 2, 57, 0, 1)]
    assert [s[0] for s in sites] == list("ABACD")
    assert [s[4:] for s in sites] == [(0, 1), (2, 2), (3, 3), (4, 4), (4, 4)]
    assert obs.location_changes(sites) == {
        "labelOnly": [4],
        "position": [2, 3, 4],
        "ambiguous": [4],
    }


def test_empty_period_and_recent_gap(tmp_path):
    path = tmp_path / "test.gz"
    path.write_bytes(gzip.compress(obs.HEADER + b"\n01000001;A;1;2;3;200401010000;0;1\n"))
    with duckdb.connect() as db:
        db.execute(
            "CREATE TABLE readings(station VARCHAR, label VARCHAR, lat DOUBLE, lon DOUBLE, "
            "elevation DOUBLE, fingerprint UBIGINT, slot INT, status UTINYINT)"
        )
        assert obs.ingest(db, path, "2000-2009") == (1, 0, 0, [])
    months = np.bincount(obs.MONTHS) * 240
    months[:12] = 0
    months[-12:] = 10
    support = obs.support([{"knownByMonth": months}])
    assert support["emptyYears"] == [2006]
    assert support["emptyMonths"] == 12
    assert support["partialMonths"] == 12
    assert support["recentGap"]


def test_shared_dates_and_leap_only():
    months = obs.MONTHS[obs.JANUARY]
    a = months >= 48
    b = months < 192
    assert obs.comparable(a, months)
    assert obs.comparable(b, months)
    assert not obs.comparable(a & b, months)
    leap = np.array([d.month == 2 and d.day == 29 for d in obs.DATES])
    assert not obs.comparable(leap[leap], obs.MONTHS[leap])
