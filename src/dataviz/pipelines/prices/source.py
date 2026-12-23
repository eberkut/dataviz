"""Weekly national supermarket prices from FranceAgriMer RNM."""

import hashlib
import json
import re
import secrets
import ssl
import time
import unicodedata
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING, override

import httpx2

if TYPE_CHECKING:
    from collections.abc import Callable

MAX_BYTES = 4_000_000
MAX_RETRY_SECONDS = 60
MAX_RETRIES = 2
WINDOW = 52
HEADER = 5
FIRST_WEEK = 3
URL = "https://rnm.franceagrimer.fr/prix"
START = date(2021, 1, 7)
WEEK = timedelta(weeks=1)
SERIES = {
    "courgette-vrac": ("2502", "COURGETTE longue verte France vrac", "Courgette en vrac"),
    "courgette-filet": (
        "2502",
        "COURGETTE longue verte France filet 1kg",
        "Courgette en filet de 1 kg",
    ),
    "ail-blanc": ("2502", "AIL blanc sec France vrac", "Ail blanc sec en vrac"),
    "aubergine": ("2502", "AUBERGINE violette France vrac", "Aubergine violette en vrac"),
    "carotte": ("2502", "CAROTTE France lavée vrac", "Carotte lavée en vrac"),
    "oignon-jaune": ("2502", "OIGNON jaune France filet 1kg", "Oignon jaune en filet de 1 kg"),
    "tomate-cocktail": (
        "2502",
        "TOMATE cocktail France barq.500g",
        "Tomate cocktail en barquette de 500 g",
    ),
    "tomate-cerise-bio": ("2502", "TOMATE cerise France biologique", "Tomate cerise bio"),
    "ail-blanc-bio": ("2502", "AIL blanc sec France biologique", "Ail blanc sec bio"),
    "aubergine-bio": ("2502", "AUBERGINE violette France biologique", "Aubergine violette bio"),
    "carotte-bio": ("2502", "CAROTTE France lavée biologique", "Carotte lavée bio"),
    "courgette-bio": (
        "2502",
        "COURGETTE longue verte France biologique",
        "Courgette longue verte bio",
    ),
    "tomate-ronde-bio": (
        "2502",
        "TOMATE ronde ou ronde grappe France biologique",
        "Tomate ronde ou en grappe bio",
    ),
    "fraise": ("2503", "FRAISE standard France barq.500g", "Fraise en barquette de 500 g"),
    "framboise": ("2503", "FRAMBOISE France barq.125g", "Framboise en barquette de 125 g"),
    "poire-conference": ("2503", "POIRE Conférence France vrac", "Poire Conférence en vrac"),
    "clementine-bio": ("2503", "CLÉMENTINE France biologique", "Clémentine bio"),
    "abricot-barquette": ("2503", "ABRICOT France barq.1kg", "Abricot en barquette de 1 kg"),
    "abricot-vrac": ("2503", "ABRICOT France 45-50mm vrac", "Abricot de 45 à 50 mm en vrac"),
    "nectarine": ("2503", "NECTARINE France barq.1kg", "Nectarine en barquette de 1 kg"),
    "peche": ("2503", "PÊCHE France barq.1kg", "Pêche en barquette de 1 kg"),
    "poire-williams": ("2503", "POIRE Williams verte France vrac", "Poire Williams verte en vrac"),
    "raisin-blanc-bio": ("2503", "RAISIN blanc France biologique", "Raisin blanc bio"),
}

type Pair = list[int | None]


def counts(values: list[Pair], premium: int, other: list[Pair] | None = None) -> tuple[int, int]:
    """Affordable and comparable week counts, optionally on shared support."""
    affordable = comparable = 0
    for (fr, foreign), partner in zip(values, values if other is None else other, strict=True):
        if fr is not None and foreign is not None and None not in partner:
            comparable += 1
            affordable += fr - foreign <= premium
    return affordable, comparable


def _literal(raw: str) -> str:
    # Labels can contain semicolons and unescaped internal quotation marks.
    if raw.startswith('"') and raw.endswith('"') and raw != '"':
        raw = raw[1:-1].replace('""', '"').replace(";;", ";")
    elif not re.fullmatch(r"[0-9]+(?:\.[0-9]{1,2})?", raw):
        raise ValueError("Invalid literal price or formula")
    return " ".join(unicodedata.normalize("NFC", raw).split())


def _records(body: bytes) -> list[str]:
    lines = body.decode("cp1252").splitlines()
    if not lines or lines[0] != "ID;PWXL;N;E" or lines[-1] != "E":
        raise ValueError("Incomplete or unexpected RNM SYLK response")
    return lines[1:-1]


def _cells(body: bytes) -> dict[int, dict[int, str]]:
    rows: dict[int, dict[int, str]] = {}
    x = y = 0
    for line in _records(body):
        # K terminates the coordinate fields. Its literal can contain semicolons.
        prefix, marker, literal = line.partition(";K")
        record, *fields = prefix.split(";")
        if record == "P":
            continue
        if record not in {"F", "C"}:
            raise ValueError("Unexpected SYLK record")
        for field in fields:
            if field.startswith("X"):
                x = int(field[1:])
            elif field.startswith("Y"):
                y = int(field[1:])
            elif record == "C":
                raise ValueError("Unexpected SYLK cell field")
        if record == "C":
            row = rows.setdefault(y, {})
            if not marker or min(x, y) <= 0 or x in row:
                raise ValueError("Missing or duplicate SYLK cell")
            row[x] = _literal(literal)
    return rows


def imported(label: str) -> str:
    return label.replace(" France", " hors Fr.", 1)


type Quotes = dict[str, dict[date, int | None]]


def _weeks(rows: dict[int, dict[int, str]], market: str) -> list[date]:
    title = {"2502": "Légumes", "2503": "Fruits"}[market]
    if rows.get(1, {}).get(1) != f"{title} France DETAIL GMS - RNM" or "euro TTC" not in rows.get(
        2, {}
    ).get(1, ""):
        raise ValueError("Wrong market or currency")
    header = rows.get(HEADER, {})
    if header.get(1) != "libellé" or header.get(2) != "unité" or len(header) < FIRST_WEEK:
        raise ValueError("Missing RNM columns")
    weeks = []
    for col in range(FIRST_WEEK, len(header) + 1):
        m = re.fullmatch(r"s(\d{1,2}) (\d{4})", header.get(col, ""))
        if not m:
            raise ValueError("Invalid ISO week")
        day = date.fromisocalendar(int(m[2]), int(m[1]), 4)
        if weeks and day != weeks[-1] + WEEK:
            raise ValueError("Broken week sequence")
        weeks.append(day)
    return weeks


def _cents(value: str) -> int | None:
    if not value:
        return None
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]{1,2})?", value):
        raise ValueError("Invalid price")
    return int(Decimal(value) * 100)


def parse(body: bytes, market: str) -> tuple[list[date], Quotes]:
    rows = _cells(body)
    weeks = _weeks(rows, market)
    wanted = {
        name
        for code, label, _ in SERIES.values()
        if code == market
        for name in (label, imported(label))
    }
    quotes: Quotes = {}
    for i, row in rows.items():
        if i <= HEADER:
            continue
        label = row.get(1, "")
        if label.startswith("Source :") and len(row) == 1:
            continue
        if not label or not row.get(2) or max(row) > len(rows[HEADER]):
            raise ValueError("Malformed RNM row")
        if label not in wanted:
            continue
        if row[2] != "le kg":
            raise ValueError(f"Unexpected unit for {label}")
        if label in quotes:
            raise ValueError(f"Duplicate series {label}")
        quotes[label] = {day: _cents(row.get(col, "")) for col, day in enumerate(weeks, FIRST_WEEK)}
    # The oldest rolling window can contain just one week in scope. RNM
    # omits labels it never surveyed during the preceding 52 weeks.
    if not quotes or (weeks[0] >= START and quotes.keys() != wanted):
        missing = wanted - quotes.keys()
        raise ValueError(f"Missing RNM series {sorted(missing)}")
    return weeks, quotes


def collect(fetch: Callable[[str, date], bytes], endpoints: dict[str, date]) -> dict:
    quotes: Quotes = {}
    sources = []
    last = endpoints["2502"] - timedelta(days=4)
    for market in ("2502", "2503"):
        monday = endpoints[market]
        if monday.weekday() != 0 or monday <= START:
            raise ValueError("Invalid RNM endpoint")
        latest = monday - timedelta(days=4)
        if latest != last:
            raise ValueError("Markets end on different weeks")
        history = []
        while latest >= START:
            body = fetch(market, monday)
            weeks, window = parse(body, market)
            if weeks[-1] != latest or len(weeks) != WINDOW:
                raise ValueError("Incomplete or shifted RNM window")
            history.append(
                {
                    "url": URL,
                    "market": market,
                    "lastDate": monday.strftime("%d-%m-%y"),
                    "sha256": hashlib.sha256(body).hexdigest(),
                }
            )
            for label, values in window.items():
                quotes.setdefault(label, {}).update(values)
            monday = weeks[0] - timedelta(days=3)
            latest = monday - timedelta(days=4)
        sources.extend(reversed(history))
    days = [START + i * WEEK for i in range((last - START) // WEEK + 1)]
    series = []
    for key, (market, label, name) in SERIES.items():
        values = [
            [quotes.get(label, {}).get(d), quotes.get(imported(label), {}).get(d)] for d in days
        ]
        if not any(None not in pair for pair in values):
            raise ValueError(f"No comparable prices for {label}")
        series.append(
            {"key": key, "market": market, "label": label, "name": name, "values": values}
        )
    return {
        "edition": last.strftime("%G-W%V"),
        "retrieved": datetime.now(UTC).date().isoformat(),
        "weeks": [d.isoformat() for d in days],
        "series": series,
        "sources": sources,
    }


def encode(payload: dict) -> bytes:
    return (
        json.dumps(payload, separators=(",", ":"), ensure_ascii=False, sort_keys=True) + "\n"
    ).encode()


class _ExportForm(HTMLParser):
    active = False

    def __init__(self) -> None:
        super().__init__()
        self.fields: dict[str, str] = {}

    @override
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        props = dict(attrs)
        if tag == "form":
            self.active = props.get("id") == "tab1"
            if self.active and (
                (props.get("method") or "").lower() != "post"
                or props.get("action") != "/prix"
                or self.fields
            ):
                raise ValueError("Unexpected RNM export form")
        elif tag == "input" and self.active and props.get("type") == "hidden":
            key = props.get("name")
            if not key or key in self.fields or not (value := props.get("value")):
                raise ValueError("Invalid RNM form fields")
            self.fields[key] = value

    @override
    def handle_endtag(self, tag: str) -> None:
        if tag == "form":
            self.active = False


def discover(page: bytes, market: str) -> date:
    form = _ExportForm()
    form.feed(page.decode("utf-8"))
    fields = form.fields
    current = fields.pop("LASTDATE", "")
    if fields != {"HEBDO": "1", "MARCHE": market}:
        raise ValueError("RNM weekly export unavailable")
    day = date.strptime(current, "%d-%m-%y")
    if day > datetime.now(UTC).date() + timedelta(days=1):
        raise ValueError("Future RNM date")
    return day - timedelta(days=day.weekday())


def _request(client: httpx2.Client, url: str, form: dict[str, str] | None = None) -> bytes:
    attempt = 0
    while True:
        wait = 2**attempt + secrets.randbelow(1000) / 1000
        try:
            with client.stream("GET" if form is None else "POST", url, data=form) as response:
                if (
                    response.status_code not in (408, 429, 500, 502, 503, 504)
                    or attempt == MAX_RETRIES
                ):
                    response.raise_for_status()
                    body = bytearray()
                    for chunk in response.iter_bytes(65536):
                        body.extend(chunk)
                        if len(body) > MAX_BYTES:
                            raise ValueError("RNM response exceeds 4 MB")
                    return bytes(body)
                if retry := response.headers.get("Retry-After"):
                    seconds = (
                        float(retry)
                        if retry.isdecimal()
                        else (parsedate_to_datetime(retry) - datetime.now(UTC)).total_seconds()
                    )
                    if seconds > MAX_RETRY_SECONDS:
                        response.raise_for_status()
                    wait = max(wait, seconds)
        except httpx2.TimeoutException, httpx2.NetworkError:
            if attempt == MAX_RETRIES:
                raise
        time.sleep(wait)
        attempt += 1


def refresh(output: Path) -> None:
    """Download complete windows sequentially and replace only a finished candidate."""
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    with httpx2.Client(
        verify=context,
        timeout=httpx2.Timeout(30, connect=10),
        follow_redirects=False,
        headers={"User-Agent": "dataviz/1 (+https://github.com/eberkut/dataviz)"},
    ) as client:
        endpoints = {
            m: discover(_request(client, f"{URL}?M{m}:12MOIS"), m) for m in ("2502", "2503")
        }

        def export(market: str, monday: date) -> bytes:
            return _request(
                client,
                URL,
                {"HEBDO": "1", "MARCHE": market, "LASTDATE": monday.strftime("%d-%m-%y")},
            )

        payload = collect(export, endpoints)
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as tmp:
        path = Path(tmp) / "prices.json"
        path.write_bytes(encode(payload))
        path.replace(output / path.name)
