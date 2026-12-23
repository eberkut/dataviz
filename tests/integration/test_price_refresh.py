import json
from datetime import UTC, date, datetime, time, timedelta
from unittest.mock import Mock
from urllib.parse import parse_qs

import httpx2
import pytest

from dataviz.pipelines.prices import snapshot as db
from dataviz.pipelines.prices import source as p


def test_refresh(monkeypatch, tmp_path, sylk, export_form):
    def respond(request):
        if request.method == "GET":
            market = request.url.query.decode()[1:5]
            return httpx2.Response(200, content=export_form(market))
        params = parse_qs(request.content.decode())
        assert params["LASTDATE"] == ["27-12-21"]
        assert params["HEBDO"] == ["1"]
        return httpx2.Response(200, content=sylk(params["MARCHE"][0]))

    client = httpx2.Client(transport=httpx2.MockTransport(respond))
    monkeypatch.setattr(p.httpx2, "Client", lambda **_kwargs: client)
    p.refresh(tmp_path)
    payload = json.loads((tmp_path / "prices.json").read_bytes())
    assert payload["edition"] == "2021-W51"
    assert len(payload["sources"]) == 2
    assert len(payload["weeks"]) == 51
    assert [series["key"] for series in payload["series"]] == list(p.SERIES)


@pytest.mark.parametrize(
    ("status", "error", "retries"),
    [
        ("429", None, 1),
        ("timeout", httpx2.ReadTimeout, 2),
        ("503", httpx2.HTTPStatusError, 2),
        ("oversize", ValueError, 0),
        ("long-wait", httpx2.HTTPStatusError, 0),
    ],
)
def test_transport(monkeypatch, status, error, retries):
    waits = []
    requests = []
    monkeypatch.setattr(p.time, "sleep", waits.append)

    def respond(request):
        requests.append(request)
        if status == "timeout":
            raise httpx2.ReadTimeout("timeout")
        if status == "oversize":
            return httpx2.Response(200, content=bytes(4000001))
        if status == "long-wait":
            return httpx2.Response(503, headers={"Retry-After": "120"})
        if status == "429" and not waits:
            return httpx2.Response(429, headers={"Retry-After": "10"})
        return httpx2.Response(503 if status == "503" else 200, content=b"done")

    with httpx2.Client(transport=httpx2.MockTransport(respond)) as client:
        if error is None:
            assert p._request(client, p.URL) == b"done"
            assert waits == [10]
        else:
            with pytest.raises(error):
                p._request(client, p.URL)
    assert len(requests) == retries + 1
    assert len(waits) == retries


@pytest.mark.parametrize(
    "scenario",
    [
        ("2026-12-28", "2026-W52", 312, "03-01-22", 6),
        ("2027-01-04", "2026-W53", 313, "11-01-21", 7),
        ("2027-01-11", "2027-W01", 314, "18-01-21", 7),
    ],
)
def test_rollover(monkeypatch, tmp_path, sylk, export_form, scenario):
    cutoff, edition, weeks, oldest, requests = scenario
    monday = date.fromisoformat(cutoff)
    clock = Mock(wraps=datetime)
    clock.now.return_value = datetime.combine(monday, time.min, tzinfo=UTC)
    monkeypatch.setattr(p, "datetime", clock)
    monkeypatch.setattr(db, "datetime", clock)
    calls = []

    def respond(request):
        if request.method == "GET":
            market = request.url.query.decode()[1:5]
            return httpx2.Response(200, content=export_form(market, monday.strftime("%d-%m-%y")))
        params = parse_qs(request.content.decode())
        market = params["MARCHE"][0]
        day = date.strptime(params["LASTDATE"][0], "%d-%m-%y")
        calls.append((market, day))
        body = sylk(market, day).replace(b"C;X5;K1.23\n", b"")
        row = b"\n".join(f"C;X{col};K2.30".encode() for col in range(3, 55))
        body = body.replace(b'C;X3;K""\nC;X4;K2.30', row)
        if day.year == 2021:
            body = body.replace(b"verte hors Fr. vrac", b"verte Espagne vrac")
        return httpx2.Response(200, content=body)

    client = httpx2.Client(transport=httpx2.MockTransport(respond))
    monkeypatch.setattr(p.httpx2, "Client", lambda **_kwargs: client)
    p.refresh(tmp_path)
    snapshot = db.parse((tmp_path / "prices.json").read_bytes())
    assert calls == [
        (market, monday - timedelta(weeks=52 * i))
        for market in ("2502", "2503")
        for i in range(requests)
    ]
    assert len(snapshot.sources) == requests * 2
    assert snapshot.sources[0].last_date == oldest
    assert snapshot.edition == edition
    assert len(snapshot.weeks) == weeks
    assert snapshot.weeks[0] == date(2021, 1, 7)
    assert snapshot.weeks[-1] == monday - timedelta(days=4)
    partial = weeks - 312
    assert snapshot.series[0].values == [(230, None)] * partial + [(230, 230)] * 312
    result = db.compare(snapshot, snapshot)
    assert result["pendingMarkets"] == []
    assert result["june"]["after"]["matched0"] == {"vrac": "26/26", "filet": "26/26"}
