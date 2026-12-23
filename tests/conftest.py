"""Synthetic weekly RNM exports shared by parser and transport tests."""

from datetime import date, timedelta

import pytest

from dataviz.pipelines.prices import source as p


@pytest.fixture
def sylk():
    def export(market="2502", monday=date(2021, 12, 27), *, quote=None):
        title = "Légumes" if market == "2502" else "Fruits"
        lines = [
            "ID;PWXL;N;E",
            "P;PGeneral",
            "F;SM5;X1;Y1",
            f'C;K"{title} France DETAIL GMS - RNM"',
            'C;Y2;K"cours Détail en euro TTC"',
            'C;Y5;K"libellé"',
            'C;X2;K"unité"',
        ]
        weeks = []
        for i in range(52):
            day = monday - timedelta(weeks=52 - i)
            weeks.append(day + timedelta(days=3))
            lines.append(f'C;X{i + 3};K"s{day.isocalendar().week} {day.isocalendar().year}"')
        labels = [
            name
            for code, label, _ in p.SERIES.values()
            if code == market
            for name in (label, p.imported(label))
        ]
        for row, name in enumerate(labels, 6):
            cells = ['C;X3;K""', "C;X4;K2.30"]
            if quote is not None:
                cells = [
                    f"C;X{col};K{value}"
                    for col, week in enumerate(weeks, 3)
                    if (value := quote(name, week)) is not None
                ]
                if not cells:
                    continue
            lines.extend([f'C;X1;Y{row};K"{name}"', 'C;X2;K"le kg"', *cells])
        if quote is None:
            lines.append("C;X5;K1.23")
        lines.extend(['C;Y50;X1;K"Source : ""RNM"";; test"', "E"])
        return "\n".join(lines).encode("cp1252")

    return export


@pytest.fixture
def export_form():
    def page(market="2502", day="28-12-21"):
        return f"""<form id="tab1" action="/prix" method="post">
        <input type="hidden" name="HEBDO" value="1">
        <input type="hidden" name="MARCHE" value="{market}">
        <input type="hidden" name="LASTDATE" value="{day}"></form>""".encode()

    return page
