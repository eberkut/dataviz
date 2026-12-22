import json
from urllib.parse import parse_qs

import httpx2
import pytest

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
