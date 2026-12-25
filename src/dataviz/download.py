"""Bounded acquisition of public files using a caller's origin and timeout policy."""

import secrets
import time
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING

import httpx2

if TYPE_CHECKING:
    from collections.abc import Callable

RETRIES = 2
MAX_DELAY = 60


def _retry_after(value: str) -> float:
    if value.isdecimal():
        return float(value)
    try:
        retry = parsedate_to_datetime(value)
    except ValueError, OverflowError:
        return 0
    # The legacy asctime form carries no time zone. HTTP dates are UTC.
    if retry.tzinfo is None:
        retry = retry.replace(tzinfo=UTC)
    return (retry - datetime.now(UTC)).total_seconds()


def request[T](
    client: httpx2.Client,
    url: str,
    consume: Callable[[httpx2.Response], T],
    *,
    form: dict[str, str] | None = None,
) -> T:
    """Retry a public query, including any interrupted reads of its response."""
    attempt = 0
    while True:
        delay = 2**attempt + secrets.randbelow(1000) / 1000
        try:
            with client.stream("GET" if form is None else "POST", url, data=form) as response:
                if response.status_code not in (408, 429, 500, 502, 503, 504) or attempt == RETRIES:
                    response.raise_for_status()
                    return consume(response)
                if retry := response.headers.get("Retry-After"):
                    seconds = _retry_after(retry)
                    if seconds > MAX_DELAY:
                        response.raise_for_status()
                    delay = max(delay, seconds)
        except httpx2.TimeoutException, httpx2.NetworkError:
            if attempt == RETRIES:
                raise
        time.sleep(delay)
        attempt += 1


def download(client: httpx2.Client, url: str, file: Path, limit: int) -> str:
    """Replace the target only on a complete GET. Return its SHA-256 digest."""
    return receive(client, url, file, limit)[0]


def receive(client: httpx2.Client, url: str, file: Path, limit: int) -> tuple[str, httpx2.Headers]:
    """Pair the digest with headers from the transfer that completed."""
    file.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=file.parent) as tmp:
        partial = Path(tmp) / "partial"

        def save(response: httpx2.Response) -> tuple[str, httpx2.Headers]:
            digest = sha256()
            with partial.open("wb") as stream:
                for chunk in response.iter_bytes(65536):
                    if stream.tell() + len(chunk) > limit:
                        raise ValueError("Source exceeds byte budget")
                    stream.write(chunk)
                    digest.update(chunk)
            return digest.hexdigest(), response.headers

        result = request(client, url, save)
        partial.replace(file)
        return result
