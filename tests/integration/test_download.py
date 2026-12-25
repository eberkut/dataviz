"""Public-source transfers are bounded and keep the last complete file on failure."""

import httpx2
import pytest

from dataviz import storage
from dataviz.download import download

URL = "https://test.invalid/"


@pytest.mark.parametrize(
    "retry", [None, "3", "Wed, 01 Jan 2020 00:00:00 GMT", "Sun Nov  6 08:49:37 1994", "invalid"]
)
def test_retry(tmp_path, monkeypatch, retry):
    sleeps = []
    monkeypatch.setattr("dataviz.download.time.sleep", sleeps.append)

    def respond(request):
        if not sleeps:
            return httpx2.Response(429, headers={"Retry-After": retry} if retry else {})
        if len(sleeps) == 1:
            raise httpx2.ReadTimeout("Temporary", request=request)
        return httpx2.Response(200, content=b"ok")

    path = tmp_path / "result"
    with httpx2.Client(transport=httpx2.MockTransport(respond)) as http:
        assert download(http, URL, path, 2) == storage.digest(b"ok")
    assert path.read_bytes() == b"ok"
    assert len(sleeps) == 2
    if retry == "3":
        assert sleeps[0] == 3


@pytest.mark.parametrize(
    ("response", "failure"),
    [
        (httpx2.Response(200, content=b"too many bytes"), ValueError),
        (httpx2.Response(503, headers={"Retry-After": "120"}), httpx2.HTTPStatusError),
        (httpx2.Response(503), httpx2.HTTPStatusError),
        (None, httpx2.ConnectTimeout),
    ],
)
def test_failure(tmp_path, monkeypatch, response, failure):
    monkeypatch.setattr("dataviz.download.time.sleep", lambda _: None)

    def respond(request):
        if response is None:
            raise httpx2.ConnectTimeout("Unavailable", request=request)
        return response

    path = tmp_path / "result"
    path.write_bytes(b"previous")
    with httpx2.Client(transport=httpx2.MockTransport(respond)) as http, pytest.raises(failure):
        download(http, URL, path, 3)
    assert list(tmp_path.iterdir()) == [path]
    assert path.read_bytes() == b"previous"


def test_retry_discards_partial_stream(tmp_path, monkeypatch):
    sleeps = []
    monkeypatch.setattr("dataviz.download.time.sleep", sleeps.append)
    path = tmp_path / "result"
    path.write_bytes(b"previous")

    def interrupted():
        yield b"x" * 65536
        raise httpx2.ReadError("Dropped during read")

    def respond(_request):
        assert path.read_bytes() == b"previous"
        if not sleeps:
            return httpx2.Response(200, content=interrupted())
        return httpx2.Response(200, content=b"complete")

    with httpx2.Client(transport=httpx2.MockTransport(respond)) as http:
        assert download(http, URL, path, 65536) == storage.digest(b"complete")
    assert len(sleeps) == 1
    assert path.read_bytes() == b"complete"
