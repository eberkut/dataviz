"""Small labelled matrices distinguish supplier direction, feedback and tax treatment."""

import gzip

import numpy as np
import pytest

from dataviz.pipelines.figaro import source as s

HEADER = s.HEADER + "\t2022 \t2023 \t2024 \r\n"
ROW = "A,C29,C29,AT,MIO_EUR,ES\t0\t0\t153.390\n"
USERS = {("C29", "AT"): 0, ("C29", "ES"): 1}


@pytest.mark.parametrize(
    ("text", "message"),
    [
        (HEADER.replace("2024", "2025"), "dimensions"),
        (HEADER.replace("c_dest", "c_orig"), "dimensions"),
        (HEADER + ROW.replace("MIO_EUR", "EUR"), "millions"),
        (HEADER + ROW.replace("A,", "Q,"), "annual"),
        (HEADER + ROW.replace("ES", "UNKNOWN"), "geography"),
        (HEADER + ROW.replace("C29", "X99"), "industry"),
        (HEADER + ROW + ROW, "Duplicate"),
        (HEADER + ROW, "Incomplete"),
    ],
)
def test_invalid_input(text, message):
    with pytest.raises(ValueError, match=message):
        s._parse(gzip.compress(text.encode()), USERS)


def test_orientation_from_supplier_to_user():
    rows = HEADER + ROW + "A,C29,C29,ES,MIO_EUR,AT\t0\t0\t78.566\n"
    for country in ("AT", "ES"):
        rows += f"A,C29,C29,{country},MIO_EUR,{country}\t0\t0\t0\n"
        for code in s.DOMESTIC:
            rows += f"A,C29,{code},{country},MIO_EUR,DOM\t0\t0\t0\n"
    table = s._parse(gzip.compress(rows.encode()), USERS)
    assert table[1, 0, 2] == 153.390
    assert table[0, 1, 2] == 78.566
    s._orientation(table, USERS)
    with pytest.raises(ValueError, match="direction"):
        s._orientation(table[:2].swapaxes(0, 1), USERS)


@pytest.fixture
def economy(monkeypatch):
    monkeypatch.setattr(s, "SECTORS", ("C29",))
    monkeypatch.setattr(s, "EU", ["AT"])
    users = {("C29", code): i for i, code in enumerate(s.ORIGINS)}
    table = np.zeros((len(users) + len(s.DOMESTIC), len(users)))
    home, abroad = users["C29", "AT"], users["C29", "ES"]
    table[home, home] = 20
    table[abroad, home] = 30
    table[-6:, home] = [20, 33, -5, 2, 0, 0]
    table[-5, abroad] = 30
    return table, users


def test_feedback_and_signed_tax_with_inactive_industries(economy):
    result = s._solve(*economy)["C29"]["AT"]
    assert result.output_bn == 0.1
    assert result.direct == pytest.approx(55)
    # €100 requires €125 at home because a fifth of output feeds back into the industry.
    assert result.va["AT"] == pytest.approx(68.75)
    assert result.va["ES"] == pytest.approx(37.5)
    assert result.tax == pytest.approx(-6.25)
    assert result.va["WRL_REST"] == 0


@pytest.mark.parametrize(
    ("row", "column", "amount", "message"),
    [
        (-1, "AT", 1, "residence"),
        (-6, "AT", -200, "Negative output"),
        (0, "AT", 1, "nonzero flows"),
        (-6, "AL", 1, "nonzero flows"),
    ],
)
def test_invalid_inactive_flows(economy, row, column, amount, message):
    table, users = economy
    table[row, users["C29", column]] = amount
    if column == "AL":
        table[-5, users["C29", column]] = -1
    with pytest.raises(ValueError, match=message):
        s._solve(table, users)


def test_zero_output_producer_withheld(economy):
    table, users = economy
    with pytest.raises(ValueError, match="undefined"):
        s._solve(np.zeros_like(table), users)


def test_bad_solution_rejected(economy, monkeypatch):
    monkeypatch.setattr(np.linalg, "solve", lambda _system, demand: demand)
    with pytest.raises(ValueError, match="residual"):
        s._solve(*economy)


def test_archive_rejects_symlink_and_wrong_bytes(tmp_path, monkeypatch):
    alias = tmp_path / "alias"
    alias.symlink_to(tmp_path, target_is_directory=True)
    with pytest.raises(ValueError, match="Unsafe archive"):
        s.acquire(alias / "archive")
    path = tmp_path / "metadata.htm"
    path.write_bytes(b"short")
    with pytest.raises(ValueError, match="incorrect size"):
        s._verified(path)
    monkeypatch.setitem(s.SOURCES[path.name], "bytes", path.stat().st_size)
    with pytest.raises(ValueError, match="differs"):
        s._verified(path)
    monkeypatch.setattr(s, "download", lambda *_args: "wrong")
    with pytest.raises(ValueError, match="differs"):
        s.acquire(tmp_path / "changed")
