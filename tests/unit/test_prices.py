import json
from datetime import date
from pathlib import Path

import pytest
from hypothesis import given
from hypothesis import strategies as st

from dataviz.pipelines.prices import source as p
from dataviz.pipelines.prices.source import counts


def test_frozen_june():
    fixture = json.loads(Path("tests/fixtures/prices.json").read_text())
    loose, net = (s["values"] for s in fixture["series"][:2])
    example = fixture["weeks"].index("2023-06-15")
    assert (loose[example], net[example]) == ([229, 227], [236, 203])
    assert counts(loose, 0, net) == (16, 17)
    assert counts(net, 0, loose) == (3, 17)
    assert counts(loose, 25, net) == (17, 17)
    assert counts(net, 25, loose) == (13, 17)
    assert counts(loose, 0) == (17, 18)
    assert counts(net, 0) == (8, 25)
    assert counts(loose, 25) == (18, 18)
    assert counts(net, 25) == (20, 25)


def test_week53_blank_tie_and_one_sided_quote(sylk):
    weeks, quotes = p.parse(sylk(), "2502")
    assert weeks[:2] == [date(2020, 12, 31), date(2021, 1, 7)]
    a, b = list(quotes.values())[-2:]
    pairs = [[a[w], b[w]] for w in weeks]
    assert pairs[:3] == [[None, None], [230, 230], [None, 123]]
    assert counts(pairs, 0) == (1, 1)
    assert counts(pairs[2:], 200) == (0, 0)
    assert p._cells(sylk())[50][1] == 'Source : "RNM"; test'


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        ("ID;PWXL;N;E", "<html>", "SYLK response"),
        ("P;PGeneral", "B;X1", "SYLK record"),
        ("C;X4;K2.30", "C;X4;K2.301", "literal price"),
        ("C;X4;K2.30", "C;X4;K2.30\nC;X4;K1", "duplicate SYLK"),
        ("C;X4;K2.30", "C;X4;E1+1;K2.30", "SYLK cell field"),
        ("C;X4;K2.30", "C;X4", "Missing or duplicate"),
        ("C;X4;K2.30", 'C;X4;K"x"', "Invalid price"),
        ("DETAIL GMS", "DETAIL", "market or currency"),
        ("libellé", "label", "RNM columns"),
        ("s53", "53", "ISO week"),
        ("s1 2021", "s2 2021", "week sequence"),
        ("le kg", "la pièce", "Unexpected unit"),
        ('C;X2;K"le kg"', 'C;X2;K""', "Malformed RNM row"),
        ("verte hors Fr. vrac", "verte France vrac", "Duplicate series"),
    ],
)
def test_bad_export(sylk, old, new, message):
    with pytest.raises(ValueError, match=message):
        p.parse(sylk().replace(old.encode("cp1252"), new.encode("cp1252")), "2502")


def test_rejects_another_market(export_form):
    with pytest.raises(ValueError, match="weekly export"):
        p.discover(export_form("2503"), "2502")


def test_rejects_future_form(export_form):
    with pytest.raises(ValueError, match="Future RNM date"):
        p.discover(export_form(day="01-01-65"), "2502")


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        (b"/prix", b"/other", "Unexpected RNM export form"),
        (b"MARCHE", b"HEBDO", "Invalid RNM form fields"),
    ],
)
def test_form_rejection(export_form, old, new, message):
    with pytest.raises(ValueError, match=message):
        p.discover(export_form().replace(old, new), "2502")


def test_discovery_ignores_surrounding_markup_and_other_forms(export_form):
    other = export_form("2503").replace(b"tab1", b"tab2")
    weekly = export_form().replace(b"</form>", b"<button>Export</button></form>")
    page = b"<main>" + other + weekly + b'<input type="hidden" name="HEBDO" value="0"></main>'
    assert p.discover(page, "2502") == date(2021, 12, 27)


@pytest.mark.parametrize("end", [date(2021, 12, 28), date(2021, 12, 20), date(2022, 1, 3)])
def test_bad_window(sylk, end):
    with pytest.raises(ValueError, match="RNM"):
        p.collect(lambda m, _d: sylk(m), {"2502": end, "2503": end})


def test_mismatched_markets(sylk):
    with pytest.raises(ValueError, match="different weeks"):
        p.collect(sylk, {"2502": date(2021, 12, 27), "2503": date(2022, 1, 3)})


def test_no_comparable_weeks(sylk):
    with pytest.raises(ValueError, match="No comparable"):
        p.collect(
            lambda m, d: sylk(m, d).replace(b"K2.30", b'K""'),
            dict.fromkeys(["2502", "2503"], date(2021, 12, 27)),
        )


pair = st.lists(st.one_of(st.none(), st.integers(1, 1000)), min_size=2, max_size=2)


@given(st.lists(st.tuples(pair, pair)), st.integers(0, 200))
def test_premium_monotonicity_and_shared_denominator(rows, premium):
    a, b = [r[0] for r in rows], [r[1] for r in rows]
    assert counts(a, 0, b)[0] <= counts(a, premium, b)[0]
    assert counts(a, 0, b)[1] == counts(b, premium, a)[1]


def test_earliest_partial_window_can_predate_a_product(sylk):
    def fetch(market, monday):
        data = sylk(market, monday)
        if monday == date(2021, 1, 11):
            return data.replace(b"verte hors Fr. vrac", b"verte Espagne vrac")
        return data

    data = p.collect(fetch, dict.fromkeys(["2502", "2503"], date(2022, 1, 10)))
    assert data["series"][0]["values"][0] == [None, None]
    assert data["weeks"][0] == "2021-01-07"
    assert len(data["weeks"]) == 53
    assert [s["lastDate"] for s in data["sources"]] == ["11-01-21", "10-01-22"] * 2


def test_full_window_cannot_drop_a_series(sylk):
    data = sylk(monday=date(2022, 1, 10)).replace(b"verte hors Fr. vrac", b"verte Espagne vrac")
    with pytest.raises(ValueError, match="Missing RNM series"):
        p.parse(data, "2502")
