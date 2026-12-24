"""Cross-check calendar support against the dates a reader can select."""

import json
from collections import defaultdict
from datetime import date

import numpy as np
import pytest

from dataviz.pipelines.weather import observations as obs
from dataviz.pipelines.weather import qualification as q


def test_seasonal_station_can_meet_the_week_threshold_without_year_round_support():
    # One three-hour outing is not enough. Each of the 90 intervals has to be known.
    complete = obs.JANUARY & np.array([d.year <= 2021 for d in obs.DATES])
    support = q._support(complete)
    assert support["eligible"] is False
    assert support["eligibleDates"] == 7
    assert support["eligibleWeeks"] == 1
    assert support["januaryDays"] == 112
    complete[obs.DATES.index(date(2009, 1, 16))] = False
    assert q._support(complete)["eligibleWeeks"] == 0
    assert q._support(complete)["eligibleDates"] == 6


def test_all_calendar_starts_match_an_independent_date_scan():
    # Include the 29 February case and clipped weeks at the end of the edition.
    complete = np.array([(d.toordinal() % 5) != 0 for d in obs.DATES])
    support = q._support(complete)
    for length, field in [(1, "eligibleDates"), (7, "eligibleWeeks")]:
        periods = defaultdict(list)
        for day, when in enumerate(obs.DATES):
            periods[when.month, when.day].extend(range(day, min(day + length, obs.DAYS)))
        qualified = 0
        for indices in periods.values():
            usable = [obs.DATES[i] for i in indices if complete[i]]
            if len({d.year for d in usable}) >= 10 and 5 * len(usable) >= 4 * len(indices):
                qualified += 1
        assert support[field] == qualified
    full = q._support(np.ones(obs.DAYS, dtype=bool))
    assert full["eligibleDates"] == full["eligibleWeeks"] == 365


def test_merge_only_contiguous_identical_positions():
    def position(start, end, altitude=5):
        return {
            "dateDebut": start,
            "dateFin": end,
            "latitude": 48,
            "longitude": 5.2,
            "altitude": altitude,
        }

    raw = [
        position("2018-01-02", ""),
        position("2009-01-01", "2013-12-31"),
        position("1900-01-01", "1990-12-31"),
        position("1995-01-01 00:00:00", "2008-12-31"),
        position("2014-01-01", "2016-12-31", 12),
        position("2017-01-01", "2017-12-31"),
    ]
    periods = q._periods(json.dumps(raw))
    assert [(p.start, p.end, p.altitude) for p in periods] == [
        (obs.START, date(2013, 12, 31), 5),
        (date(2014, 1, 1), date(2016, 12, 31), 12),
        (date(2017, 1, 1), date(2017, 12, 31), 5),
        (date(2018, 1, 2), date(2025, 12, 31), 5),
    ]
    with pytest.raises(ValueError, match="Inverted"):
        q._periods(json.dumps([position("2024-01-01", "2023-12-31")]))


def test_archive_coordinate_audit_counts_days_once_per_position():
    site = q.Position(latitude=0, longitude=0, altitude=7, dateDebut="2006-01-01", dateFin="")
    selected = np.zeros(obs.DAYS, dtype=bool)
    selected[:2] = True
    first, last = map(int, obs.DAYTIME[0, [0, -1]])
    locations = [
        ["night", -1, 0, 7, 0, first - 1],
        ["early", 0, 0, 7, first, first + 2],
        ["changed", 1, 0, 8, first + 3, last - 1],
        ["renamed", 0, 0, 7, last, obs.SLOTS - 1],
    ]
    positions = q._coordinates(site, selected, locations)
    assert [(p["distanceMetres"], p["altitude"], p["completeDays"]) for p in positions] == [
        (0, 7, 2),
        (111_195, 8, 1),
    ]
