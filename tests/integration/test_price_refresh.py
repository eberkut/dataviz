import json
from datetime import UTC, date, datetime, time, timedelta
from itertools import pairwise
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
        ("legacy-date", None, 1),
        ("timeout", httpx2.ReadTimeout, 2),
        ("503", httpx2.HTTPStatusError, 2),
        ("oversize", ValueError, 0),
        ("long-wait", httpx2.HTTPStatusError, 0),
    ],
)
def test_transport(monkeypatch, status, error, retries):
    waits = []
    requests = []
    monkeypatch.setattr("dataviz.download.time.sleep", waits.append)

    def respond(request):
        requests.append(request)
        if status == "timeout":
            raise httpx2.ReadTimeout("timeout")
        if status == "oversize":
            return httpx2.Response(200, content=bytes(4000001))
        if status == "long-wait":
            return httpx2.Response(503, headers={"Retry-After": "120"})
        if status == "legacy-date" and not waits:
            return httpx2.Response(503, headers={"Retry-After": "Sun Nov  6 08:49:37 1994"})
        if status == "429" and not waits:
            return httpx2.Response(429, headers={"Retry-After": "10"})
        return httpx2.Response(503 if status == "503" else 200, content=b"done")

    with httpx2.Client(transport=httpx2.MockTransport(respond)) as client:
        if error is None:
            assert p._request(client, p.URL) == b"done"
            if status == "429":
                assert waits == [10]
            else:
                assert 1 <= waits[0] < 2
        else:
            with pytest.raises(error):
                p._request(client, p.URL)
    assert len(requests) == retries + 1
    assert len(waits) == retries


def _rollover_snapshot(monkeypatch, tmp_path, sylk, export_form, scenario):
    cutoff, edition, weeks, oldest, requests = scenario
    domestic = p.SERIES["courgette-vrac"][1]
    sentinels = {date(2021, 1, 7): "2.31", date(2021, 1, 14): "3.57"}

    def quote(label, week):
        # RNM omits the domestic row in the two oldest partial exports.
        if label == domestic and week <= date(2021, 1, 14):
            return None
        if label == p.imported(domestic) and week in sentinels:
            return sentinels[week]
        return "2.30"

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
        body = sylk(market, day, quote=quote)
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
    assert snapshot.series[0].values == [(None, 231), (None, 357)] + [(230, 230)] * (weeks - 2)
    return snapshot


def test_rollover(monkeypatch, tmp_path, sylk, export_form):
    scenarios = [
        ("2026-12-28", "2026-W52", 312, "03-01-22", 6),
        ("2027-01-04", "2026-W53", 313, "11-01-21", 7),
        ("2027-01-11", "2027-W01", 314, "18-01-21", 7),
    ]
    snapshots = []
    for scenario in scenarios:
        with monkeypatch.context() as patch:
            snapshots.append(_rollover_snapshot(patch, tmp_path, sylk, export_form, scenario))

    for old, new in pairwise(snapshots):
        result = db.compare(new, old)
        assert not result["revisedRows"]
        assert result["pendingMarkets"] == []
        assert result["june"]["after"]["matched0"] == {"vrac": "26/26", "filet": "26/26"}
        assert result["coverageWindows"] == {
            "previous52": {
                "edition": old.edition,
                "start": str(old.weeks[-52]),
                "end": str(old.weeks[-1]),
            },
            "latest52": {
                "edition": new.edition,
                "start": str(new.weeks[-52]),
                "end": str(new.weeks[-1]),
            },
        }

        missing = new.model_copy(deep=True)
        missing.series[0].values[0] = (None, None)
        revised = db.compare(missing, old)
        assert revised["revisedRows"] == [
            {
                "key": "courgette-vrac",
                "week": "2021-01-07",
                "before": [None, 231],
                "after": [None, None],
            }
        ]
        assert revised["analyticalSha256"]["after"] != result["analyticalSha256"]["after"]
        assert (
            revised["series"]["courgette-vrac"]["pairs"]
            == result["series"]["courgette-vrac"]["pairs"]
        )
