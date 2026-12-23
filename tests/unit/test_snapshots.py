import json
from datetime import date, timedelta
from pathlib import Path

import pytest

from dataviz.pipelines.prices import snapshot as db


@pytest.fixture(scope="module")
def june_bytes():
    return Path("tests/fixtures/prices.json").read_bytes()


@pytest.fixture
def frozen(june_bytes):
    return db.parse(june_bytes, fixtures=True)


def test_canonical_format_and_retrieval_date(june_bytes):
    raw = june_bytes
    with pytest.raises(ValueError, match="Noncanonical"):
        db.parse(raw + b" ", fixtures=True)
    with pytest.raises(ValueError, match="after retrieval"):
        db.parse(db.prices.encode(json.loads(raw) | {"retrieved": "2021-01-07"}), fixtures=True)


@pytest.mark.parametrize(
    "field", ["edition", "weeks", "series", "sources", "unit", "values", "label", "price"]
)
def test_malformed(field, june_bytes):
    s = json.loads(june_bytes)
    first = s["series"][0]
    match field:
        case "edition":
            s["edition"] = "2026-W51"
        case "weeks" | "series" | "sources":
            s[field].pop(0)
        case "values":
            first["values"].pop()
        case "label":
            first["label"] = "wrong"
        case "price":
            first["values"][0] = [0, 1.15]
        case _:
            s["unit"] = "piece"
    with pytest.raises(ValueError, match=r"validation error|Invalid edition"):
        db.parse(db.prices.encode(s), fixtures=True)


def test_completed_week_cutoff(june_bytes):
    payload = json.loads(june_bytes)
    thursday = date.fromisoformat(payload["weeks"][-1])
    for days in (0, 2):
        payload["retrieved"] = str(thursday + timedelta(days=days))
        with pytest.raises(ValueError, match="after retrieval"):
            db.parse(db.prices.encode(payload), fixtures=True)
    for days in (3, 4):
        payload["retrieved"] = str(thursday + timedelta(days=days))
        db.parse(db.prices.encode(payload), fixtures=True)


def test_coverage_and_time(frozen):
    old = frozen
    new = old.model_copy(deep=True)
    new.retrieved += timedelta(days=1)
    report = db.compare(new, old)
    assert not report["changed"]
    assert report["analyticalSha256"]["before"] == report["analyticalSha256"]["after"]
    with pytest.raises(ValueError, match="predates"):
        db.compare(old, new)
    new.series[0].values = [(None, None)] * len(old.weeks)
    with pytest.raises(ValueError, match="Coverage"):
        db.compare(new, old)


def test_pending_calendar_and_partial_observations(frozen):
    prior = frozen
    new = prior.model_copy(deep=True)
    day = new.weeks[-1] + db.prices.WEEK
    new.weeks.append(day)
    new.edition = day.strftime("%G-W%V")
    for series in new.series:
        series.values.append((None, None))
    pending = db.compare(new, prior)
    assert pending["calendarExtended"]
    assert pending["pendingMarkets"] == ["2502", "2503"]
    assert not pending["changed"]
    assert all(d < str(day) for d in pending["latestObservation"].values())
    new.series[0].values[-1] = (None, 300)
    partial = db.compare(new, prior)
    assert partial["changed"]
    assert partial["analyticalSha256"]["before"] != partial["analyticalSha256"]["after"]
    assert partial["pendingMarkets"] == ["2503"]
    assert partial["latestObservation"]["2502"] == str(day)
    assert not partial["revisedRows"]


def test_one_cent_correction_with_an_empty_new_week(frozen):
    old = frozen
    week = old.weeks.index(date(2023, 6, 15))
    old.series[0].values[week] = (227, 227)
    new = old.model_copy(deep=True)
    new.series[0].values[week] = (228, 227)
    new.weeks.append(old.weeks[-1] + db.prices.WEEK)
    for series in new.series:
        series.values.append((None, None))
    report = db.compare(new, old)
    assert report["changed"]
    assert report["june"]["before"]["matched0"] == {"vrac": "17/17", "filet": "3/17"}
    assert report["june"]["after"]["matched0"] == {"vrac": "16/17", "filet": "3/17"}
    assert report["june"]["after"]["matched25"] == {"vrac": "17/17", "filet": "13/17"}
    assert report["june"]["after"]["independent0"] == {"vrac": "17/18", "filet": "8/25"}
    assert report["june"]["after"]["independent25"] == report["june"]["before"]["independent25"]
    assert report["revisedRows"] == [
        {"key": "courgette-vrac", "week": "2023-06-15", "before": [227, 227], "after": [228, 227]}
    ]


def test_revision_report_caps_details_but_counts_every_revision(frozen):
    old = frozen
    new = old.model_copy(deep=True)
    n = db.ROW_LIMIT + 1
    for i in range(n):
        new.series[0].values[i] = (1234 + i, 2345 + i)
    report = db.compare(new, old)
    assert len(report["revisedRows"]) == db.ROW_LIMIT
    assert report["series"]["courgette-vrac"]["revised"] == n


def test_one_sided_coverage_loss_without_a_lost_pair(frozen):
    series = frozen.series[0]
    series.values = [(110, 125)] * (len(frozen.weeks) - 52) + [(None, 125)] * 52
    new = frozen.model_copy(deep=True)
    new.series[0].values[-52] = (None, None)
    new.series[0].values[-1] = (None, None)
    report = db.compare(new, frozen)
    assert report["decliningOrigins"] == [{"key": series.key, "origin": "imports", "delta": -2}]
    change = report["series"][series.key]
    assert change["delta"] == 0
    assert change["origins"]["imports"] == {
        "previous52": 52,
        "latest52": 50,
        "minimum52": 50,
        "lastQuote": str(new.weeks[-2]),
    }
    assert change["origins"]["france"]["latest52"] == 0
    assert change["origins"]["france"]["lastQuote"] == str(new.weeks[-53])


def test_historical_gap_in_a_shifted_window(frozen):
    series = frozen.series[0]
    series.values = [(110, 125)] + [(None, 125)] * 52 + [(110, 125)] * (len(frozen.weeks) - 53)
    coverage = db.compare(frozen, frozen)["series"][series.key]["origins"]
    assert coverage["france"]["minimum52"] == 0
    assert coverage["france"]["latest52"] == 52
    assert coverage["imports"]["minimum52"] == 52
