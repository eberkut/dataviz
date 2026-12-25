import pytest

from dataviz.pipelines.materials import snapshot as db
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
        (HEADER + SERIES.replace(b"THS_T", b"T"), "missing"),
        (HEADER + SERIES.replace(b"0.001", b"0.0001"), "tonnes"),
        (HEADER + SERIES.replace(b"0.001", b"-1"), "tonnes"),
        (HEADER + SERIES.replace(b" i", b" p"), "flag"),
        (HEADER + SERIES.replace(b":\t", b""), "shorter"),
    ],
)
def test_reject_ambiguous_series(raw, reason):
    with pytest.raises(ValueError, match=reason):
        s.parse(raw, FRANCE)


def test_signed_contribution_and_flags_are_preserved():
    assert s._cell("-0.001 i e") == s.Cell(t=-1, flags="ei")
    assert s._cell(": e") == s.Cell(t=None, flags="e")
    assert s._cell("0") == s.Cell(t=0, flags="")


def test_reconcile_accounts_for_independent_rounding_and_missing_terms():
    unit = s.Cell(t=1, flags="")
    missing = s.Cell(t=None, flags="i")
    s._reconcile(s.Cell(t=96, flags=""), [unit] * 64)
    s._reconcile(s.Cell(t=6, flags=""), [unit] * 12)
    s._reconcile(missing, [unit] * 12)
    s._reconcile(s.Cell(t=100, flags=""), [unit] * 11 + [missing])
    with pytest.raises(ValueError, match="reconcile"):
        s._reconcile(s.Cell(t=97, flags=""), [unit] * 64)
    with pytest.raises(ValueError, match="reconcile"):
        s._reconcile(s.Cell(t=5, flags=""), [unit] * 12)


def test_negative_contributions_use_the_magnitude_for_revision_alerts():
    prior = s.Cell(t=-100, flags="")
    assert not db._large_change(prior, s.Cell(t=-101, flags=""))
    assert db._large_change(prior, s.Cell(t=-75, flags=""))
    assert db._large_change(prior, s.Cell(t=10, flags=""))


def test_common_year_must_have_every_selected_cell():
    products = {"2010": {"MF221": {"CPA_F": s._cell("1")}}}
    countries = {"2010": {"FR": {"RMC": s._cell(":")}}}
    with pytest.raises(ValueError, match="No complete year"):
        s.latest_common(products, countries)
