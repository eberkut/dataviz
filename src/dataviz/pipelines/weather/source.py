"""Catalogue and resource verification for Météo-France six-minute readings."""

import json
import re
import ssl
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING, Literal

import httpx2

from dataviz import storage
from dataviz.download import download, receive
from dataviz.pipelines.weather import observations

if TYPE_CHECKING:
    import duckdb

CATALOGUE = "https://www.data.gouv.fr/api/1/datasets/donnees-climatologiques-de-base-6-minutes/"
DATASET = "6569ad61106d1679c93cdf77"
PREFIX = "https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/MIN/"
NAME = re.compile(r"MN_(\d{2,3})_(?:previous-|latest-)?(\d{4}-\d{4})\.csv\.gz")
SMOKE = ("29", "75", "973")
# Catalogue reviewed on 23 December 2026. A disappearing territory needs explicit
# investigation. Additional areas are processed and listed for review.
BASELINE = frozenset(f"{code:02d}" for code in (*range(1, 96), *range(971, 976), *range(984, 989)))
YEARS = range(observations.START.year, observations.END.year)
# The 23 December 2026 catalogue has no 2010-2019 partition for Seine-Saint-Denis.
KNOWN_GAPS = frozenset(("93", year) for year in range(2010, 2020))
RESOURCE_LIMIT = 250_000_000
type Scope = Literal["inventory", "smoke", "national"]


def client() -> httpx2.Client:
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    return httpx2.Client(
        verify=context,
        timeout=httpx2.Timeout(60, connect=10),
        follow_redirects=False,
        headers={"User-Agent": "dataviz/1 (+https://github.com/eberkut/dataviz)"},
    )


def parse(raw: bytes, scope: Scope) -> dict:
    catalogue = json.loads(raw)
    if catalogue["id"] != DATASET or catalogue["license"] != "lov2":
        raise ValueError("Unexpected dataset")
    excluded = []
    resources = []
    periods: set[tuple[str, int]] = set()
    for item in catalogue["resources"]:
        if item["format"] != "csv.gz":
            excluded.append(item["title"])
            continue
        url = item["url"]
        match = NAME.fullmatch(url.removeprefix(PREFIX))
        if not url.startswith(PREFIX) or not match:
            raise ValueError("Unexpected six-minute URL")
        code, period = match.groups()
        low, high = map(int, period.split("-"))
        years = {(code, year) for year in range(low, high + 1)}
        if not years or years & periods:
            raise ValueError("Invalid or overlapping weather partitions")
        periods.update(years)
        resources.append(
            {
                "code": code,
                "period": period,
                "id": item["id"],
                "title": item["title"],
                "url": url,
                "size": item["filesize"],
                "modified": item["last_modified"],
                "checksum": item["checksum"],
                "analysisChecksum": item["extras"].get("analysis:checksum"),
            }
        )
    codes = sorted({item["code"] for item in resources})
    missing = {
        code: [year for year in YEARS if (code, year) not in periods]
        for code in sorted(BASELINE.union(codes))
    }
    unexplained = {
        code: gaps
        for code, years in missing.items()
        if (gaps := [year for year in years if (code, year) not in KNOWN_GAPS])
    }
    selected = {"smoke": list(SMOKE), "national": codes, "inventory": []}[scope]
    required = BASELINE.union(codes) if scope == "national" else set(selected)
    if gaps := {code: unexplained[code] for code in sorted(required & unexplained.keys())}:
        raise ValueError(f"Missing weather partitions: {gaps}")
    if len({r["id"] for r in resources}) != len(resources):
        raise ValueError("Duplicate weather resource ID")
    return {
        "dataset": DATASET,
        "license": catalogue["license"],
        "publisher": catalogue["organization"]["name"],
        "addedGroups": sorted(set(codes) - BASELINE),
        "missingGroups": sorted(BASELINE - set(codes)),
        "catalogueDigest": storage.digest(raw),
        "groups": selected,
        "resources": sorted(resources, key=lambda x: (x["code"], x["period"])),
        "excluded": excluded,
        "missingYears": {code: missing[code] for code in codes},
        "unexpectedMissingYears": unexplained,
    }


def _probe(http: httpx2.Client, record: dict) -> None:
    """Capture a validator for mutable partitions before distributing work."""
    try:
        response = http.head(record["url"], timeout=5)
        response.raise_for_status()
    except httpx2.HTTPError:
        record["probe"] = None
    else:
        record["probe"] = {
            "etag": response.headers.get("etag"),
            "lastModified": response.headers.get("last-modified"),
            "length": response.headers.get("content-length"),
            "checked": datetime.now(UTC).isoformat(),
        }


def binding(record: dict, received: dict) -> str:
    """Treat ETags as opaque validators. Catalogue analysis may lag the actual object."""
    probe = record.get("probe") or {}
    length = int(probe.get("length") or record["size"])
    if length != received["bytes"] or any(
        probe.get(key) and probe[key] != received[key] for key in ("etag", "lastModified")
    ):
        raise ValueError(f"Resource changed since inventory: {record['id']}")
    if probe.get("etag") and not probe["etag"].startswith("W/"):
        return "etag"
    return "unverified"


def discover(scope: Scope) -> dict:
    with TemporaryDirectory() as tmp, client() as http:
        path = Path(tmp) / "catalogue.json"
        download(http, CATALOGUE, path, storage.MAX_FILE_BYTES)
        inventory = parse(storage.read(path), scope)
        inventory["retrieved"] = datetime.now(UTC).isoformat()
        with ThreadPoolExecutor(max_workers=5) as pool:
            probes = [
                pool.submit(_probe, http, item)
                for item in inventory["resources"]
                if item["code"] in inventory["groups"]
                and ("_latest-" in item["url"] or "_previous-" in item["url"])
            ]
            for probe in probes:
                probe.result()
        return inventory


def load(
    db: duckdb.DuckDBPyConnection,
    records: list[dict],
    folder: Path,
) -> list[dict]:
    db.execute("""
        CREATE TABLE readings(
           station VARCHAR, label VARCHAR, lat DOUBLE, lon DOUBLE, elevation DOUBLE,
           fingerprint UBIGINT, slot INTEGER, status UTINYINT)
    """)
    sources = []
    with client() as http:
        for record in records:
            url = record["url"]
            match = NAME.fullmatch(url.removeprefix(PREFIX))
            if (
                not url.startswith(PREFIX)
                or not match
                or match.groups() != (record["code"], record["period"])
            ):
                raise ValueError("Invalid inventory resource")
            path = folder / "observations.csv.gz"
            digest, headers = receive(http, url, path, RESOURCE_LIMIT)
            acquired = {
                "id": record["id"],
                "sha256": digest,
                "bytes": path.stat().st_size,
                "retrieved": datetime.now(UTC).isoformat(),
                "etag": headers.get("etag"),
                "lastModified": headers.get("last-modified"),
            }
            acquired["binding"] = binding(record, acquired)
            rows, included, usable, ids = observations.ingest(db, path, record["period"])
            path.unlink()
            sources.append(
                acquired
                | {
                    "rows": rows,
                    "inScopeRows": included,
                    "usableRows": usable,
                    "stationIds": ids,
                    "exclusion": None if included else "no rows in edition",
                }
            )
    return sources
