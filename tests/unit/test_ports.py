"""Port labels, calendar boundaries and the 16-cell eligibility rule."""

import gzip
from collections import Counter
from datetime import UTC, datetime

import pytest

from dataviz.pipelines.ports import source as s

Q = (105, 25, 80, 57)
HEADER = s.HEADER + "\t2017-Q1\t2017-Q2\t2017-Q3\t2017-Q4\n"
LINE = "Q,TOTAL,IN,TOTAL,TOTAL,TEU,ES_2ESALC\t0\t1\t2\t3\n"


@pytest.mark.parametrize(
    ("code", "label", "year", "quarter", "message"),
    [
        ("ES", "Spain", "2017", Q, "pattern"),
        ("ES_2ESALC", "Other ports", "2017", Q, "label"),
        ("ES_2ESALC", "Offshore facilities", "2017", Q, "label"),
        ("ES_2ESALC", "Al\nacant", "2017", Q, "label"),
        ("UK_1GBMME", "Tees", "2020", Q, "UK reporting"),
        ("ES_2ESALC", "Alicante", "2017", (-1, 0, 0, 0), "greater"),
        ("ES_2ESALC", "Alicante", "2017", (20, 1, 9, 10), "emptyAboveTotal"),
        ("ES_2ESALC", "Alicante", "2017", (0, 0, 9, 1), "zeroAnnualTraffic"),
    ],
)
def test_invalid_port(code, label, year, quarter, message):
    with pytest.raises(ValueError, match=message):
        s.Port(code=code, name=label, years={year: [quarter] * 4})


def test_unique_ordered_codes_and_gap_free_calendar():
    port = s.Port(code="ES_2ESALC", name="Alicante", years={"2017": [Q] * 4})
    with pytest.raises(ValueError, match="Duplicate"):
        s.Ports(edition="2017-2017", ports=[port, port])
    with pytest.raises(ValueError, match="coverage"):
        s.Ports(edition="2017-2018", ports=[port])
    with pytest.raises(ValueError, match="completed year"):
        s.sources(datetime.now(UTC).year)


@pytest.mark.parametrize(
    ("raw", "message"),
    [
        (HEADER.replace("unit", "unexpected"), "dimensions"),
        (HEADER.replace("Q3", "Q4"), "quarter"),
        (HEADER + LINE + LINE, "Duplicate"),
        (HEADER + LINE.rstrip()[:-2], "truncated"),
    ],
)
def test_quarterly_table_rejects_bad_keys_or_dimensions(raw, message):
    with pytest.raises(ValueError, match=message):
        s._rows(gzip.compress(raw.encode()), 2018, 2017)


def test_require_complete_reporting_before_adding_a_year(monkeypatch):
    raw = gzip.compress((HEADER + LINE).encode())
    with pytest.raises(ValueError, match="coverage"):
        s._rows(raw, 2018, 2018)
    monkeypatch.setattr(s, "MAX_TABLE", len(HEADER))
    with pytest.raises(ValueError, match="budget"):
        s._rows(raw, 2018, 2017)


@pytest.mark.parametrize(
    ("totals", "reason"),
    [
        ([":", "1", "1", "1"], "missing"),
        (["23 p", "1", "1", "1"], "flaggedOrInvalid"),
        (["-5", "1", "1", "1"], "flaggedOrInvalid"),
        (["0", "1", "1", "1"], "emptyAboveTotal"),
        (["0", "0", "1", "1"], "zeroAnnualTraffic"),
        (["2", "1", "1"], "missing"),
    ],
)
def test_bad_quarter_excludes_whole_port_year(totals, reason):
    audit = Counter()
    flags = Counter()
    assert s._year([[v] * 4 for v in totals], 0, audit, flags) is None
    assert flags == ({"p": 4} if "23 p" in totals else {})
    assert audit == {reason: 1}


def test_refuse_download_through_a_symlink(tmp_path):
    link = tmp_path / "alias"
    link.symlink_to(tmp_path, target_is_directory=True)
    with pytest.raises(ValueError, match="Unsafe archive"):
        s.acquire(link / "new", 2017)
    assert not (tmp_path / "new").exists()
