"""Calendar, duplicate handling, quality flags and shared support."""

import gzip
from datetime import date

import duckdb
import numpy as np
import pytest

from dataviz.pipelines.weather import observations as obs


@pytest.mark.parametrize(
    ("day", "hour"),
    [(date(2024, 2, 29), 8), (date(2024, 3, 31), 7), (date(2024, 10, 27), 8)],
)
def test_interval_end(day, hour):
    slots = obs.DAYTIME[(day - obs.START).days]
    assert len(slots) == 90
    assert slots[0] % 240 == hour * 10 + 1
    assert slots[-1] == slots[0] + 89


def test_window_counts():
    values = np.ones(obs.SLOTS, dtype=np.uint8)
    indices = obs.DAYTIME[obs.JANUARY]
    values[indices[0, 10]] = 2  # rain reported at 10:06
    values[indices[1, 39]] = 4  # rain reported at 13:00
    values[indices[2, 9]] = 2  # an interval before departure
    values[indices[3, -1]] = 0  # missing at the end of the observation day
    values[indices[4, 20:50]] = 2  # +/- an hour cannot avoid the rain
    assert obs.counts(*obs.january(values)) == [136, 138, 139, 139]
    assert obs.counts(*obs.january(values, strict=True)) == [136, 137, 138, 138]
    summary = obs.coverage(values, metropolitan=True)
    assert summary["eligible"]
    assert summary["completeDays"] == obs.DAYS - 1
    assert summary["strictDays"] == obs.DAYS - 2
    assert summary["provisional"] == 1
    assert obs.coverage(values, metropolitan=False)["exclusion"] == "FU unverified"


def test_identical_and_conflicting_records():
    with duckdb.connect() as db:
        db.execute("""CREATE TABLE readings AS SELECT * FROM (VALUES
            ('01111001',0,1,1), ('01111001',0,1,1), ('01111001',1,2,2),
            ('01111001',1,2,3), ('01111001',1,2,2), ('01111001',3,4,4))
            t(station,slot,status,fingerprint)""")
        values, qa = obs.series(db, "01111001")
    assert qa == {
        "firstSlot": 0,
        "lastSlot": 3,
        "duplicates": 2,
        "conflicts": 1,
        "repeated": [
            {
                "year": 2006,
                "duplicates": 2,
                "conflicts": 1,
                "conflictingRecords": 2,
                "discarded": 4,
            },
        ],
    }
    assert values[:4].tolist() == [1, 0, 0, 4]


@pytest.mark.parametrize("data", [b"bad header", obs.HEADER + b"\n"])
def test_empty_or_wrong_schema(tmp_path, data):
    path = tmp_path / "test.gz"
    path.write_bytes(gzip.compress(data))
    with duckdb.connect() as db, pytest.raises(ValueError, match=r"Unexpected|Empty"):
        obs.ingest(db, path, "2006-2009")


@pytest.mark.parametrize(
    "row",
    [
        b"001;A;1;2;3;200601010000",
        b"01000001;A;1;2;3;200601010005",
        b"01000001;A;NaN;2;3;200601010000",
        b"01000001;A;1;2;3;201001010000",
    ],
)
def test_station_grid_validation(tmp_path, row):
    path = tmp_path / "test.gz"
    path.write_bytes(gzip.compress(obs.HEADER + b"\n" + row + b";0.0;1\n"))
    with (
        duckdb.connect() as db,
        pytest.raises(duckdb.InvalidInputException, match="Invalid station"),
    ):
        obs.ingest(db, path, "2006-2009")


def test_no_strict_reference_dates():
    values = np.full(obs.SLOTS, 3, dtype=np.uint8)
    assert obs.counts(*obs.january(values)) == [140] * 4
    assert obs.counts(*obs.january(values, strict=True)) == [0] * 4
