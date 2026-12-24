from datetime import date

import pytest

from dataviz.pipelines.materials import source as s

HEADER = b"geo,freq,indic_env,material,unit\\TIME_PERIOD\t2009 \t2010 \n"
SERIES = b"FR,A,DE,MF2,THS_T\t:\t0.001 i\n"
FRANCE = s.COUNTRIES._replace(items=("FR",), fields=("DE",))


def test_select_dimensions_by_name_and_unit():
    raw = HEADER + SERIES.replace(b"THS_T", b"T") + SERIES
    assert s.parse(raw, FRANCE) == {"2010": {"FR": {"DE": s.Cell(t=1, flags="i")}}}


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        (HEADER.replace(b"freq", b"geo"), "dimensions"),
        (HEADER.replace(b"2009", b"2008"), "years"),
        (HEADER + SERIES + SERIES, "Duplicate"),
        (HEADER + SERIES.replace(b"THS_T", b"T"), "Missing"),
        (HEADER + SERIES.replace(b"0.001", b"0.0001"), "tonnes"),
        (HEADER + SERIES.replace(b"0.001", b"-1"), "tonnes"),
        (HEADER + SERIES.replace(b" i", b" p"), "flag"),
        (HEADER + SERIES.replace(b":\t", b""), "shorter"),
    ],
)
def test_reject_ambiguous_series(raw, reason):
    with pytest.raises(ValueError, match=reason):
        s.parse(raw, FRANCE)


def test_counts_zero_and_preserves_flags_on_missing_estimates():
    row = {key: s._cell("1") for key in s.PRODUCTS.fields}
    row.update(CPA_F=s._cell("3 i"), TOTAL=s._cell(": e"))
    assert s.derive(row) == {
        "groups": s.Cell(t=3000, flags=""),
        "gap": s.Cell(t=0, flags="i"),
        "other": s.Cell(t=None, flags="ei"),
    }
    row.update(CPA_C27=s._cell(": i e"), TOTAL=s._cell("10"))
    assert all(value == s.Cell(t=None, flags="ei") for value in s.derive(row).values())


def test_negative_residual_is_an_error():
    row = {key: s._cell("1") for key in s.PRODUCTS.fields}
    row.update(s.derive(row))
    with pytest.raises(ValueError, match="Negative"):
        s._check_table({"2010": dict.fromkeys(s.PRODUCTS.items, row)}, s.PRODUCTS, date(2011, 1, 1))


def test_common_year_must_have_every_selected_cell():
    products = {"2010": {"MF221": {"CPA_F": s._cell("1")}}}
    countries = {"2010": {"FR": {"RMC": s._cell(":")}}}
    with pytest.raises(ValueError, match="No complete year"):
        s.latest_common(products, countries)
