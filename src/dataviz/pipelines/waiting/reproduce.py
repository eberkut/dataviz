"""Reproduce the December 2026 edition from six pinned Parquet files."""

import json
import ssl
from contextlib import ExitStack
from datetime import UTC, datetime
from functools import cache
from hashlib import file_digest
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING

import duckdb
import httpx2

from dataviz import storage
from dataviz.download import download
from dataviz.pipelines.waiting import analysis
from dataviz.pipelines.waiting.snapshot import EDITION, ROOT

if TYPE_CHECKING:
    from collections.abc import Callable

CACHE = Path(".local/waiting")
OUTPUT = Path(".local/candidate/waiting")
REFERENCE = ROOT / "waiting.json"
SUPPLEMENT = ROOT / "sensitivity.json"
LAG = (
    "https://huggingface.co/datasets/musacim/termination-lag-trajectories/"
    "resolve/cfd7808e4307a8b198c1ec85a8e4a7c705d91609/data"
)
BENCH = (
    "https://huggingface.co/datasets/yoonholee/terminalbench-trajectories/"
    "resolve/04e8940f5b6736a7ce8d22224fe2f2af74163ed2/data"
)
INPUTS = {
    f"{LAG}/qwen3coder_verified_minisweagent/patches.parquet": (
        41_062_562,
        "028e3a1b8dfdf38fd8224b8ceda7ddddef9280b587c36b55f17fad73c68dc0cf",
    ),
    f"{LAG}/qwen3coder_verified_minisweagent/trajectories.parquet": (
        7_257_543,
        "a996fe79ea7104de123f756ce076e1d6cf7e5e811c7edb15836a16841b159a2e",
    ),
    f"{LAG}/qwen3coder_verified/patches.parquet": (
        4_159_361,
        "aab66bf3bb631c55f4c7ebef85bb8d0bb3cf3c45efd4bc925051b2acec1c0747",
    ),
    f"{LAG}/qwen3coder_verified/trajectories.parquet": (
        22_080_873,
        "bcfc8dedb0cc2ee3c5177d4d6931b7fe2fe21e89d5ae1648d7170d9f5cbbab46",
    ),
    f"{BENCH}/train-00000-of-00002.parquet": (
        114_356_912,
        "e95bc8dc9f3e1b2f3c6c383d0a060064205d87e93e9ac9541847d1c511effdfa",
    ),
    f"{BENCH}/train-00001-of-00002.parquet": (
        106_636_988,
        "00d61614054bedcbadda9974cef30fe1e07d1701e7126edfa210f99840ae99b2",
    ),
}


def _check_host(request: httpx2.Request) -> None:
    host = request.url.host
    if request.url.scheme != "https" or not (
        host == "huggingface.co" or host.endswith((".hf.co", ".huggingface.co"))
    ):
        raise ValueError("Unexpected dataset redirect")


def _source(client: Callable[[], httpx2.Client], url: str) -> tuple[Path, dict]:
    size, expected = INPUTS[url]
    path = CACHE / ("data_" + url.split("/data/")[1].replace("/", "_"))
    if path.resolve() != path.absolute():
        raise ValueError("Unsafe research cache")
    if not path.exists():
        with TemporaryDirectory(dir=CACHE) as folder:
            temp = Path(folder) / "download"
            try:
                digest = download(client(), url, temp, size)
            except httpx2.HTTPError:
                # The redirect URL can include a temporary file credential.
                raise ValueError(f"Dataset transfer failed for {path.name}") from None
            if digest != expected:
                raise ValueError("Dataset download did not match the pinned digest")
            temp.replace(path)
    with path.open("rb") as stream:
        if path.stat().st_size != size or file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError(f"Invalid cached dataset {path.name}")
    stamp = datetime.fromtimestamp(path.stat().st_mtime, UTC)
    return path, {
        "url": url,
        "bytes": size,
        "sha256": expected,
        "retrievedAt": stamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def _derive(files: dict[str, Path]) -> tuple[bytes, bytes, dict[str, int]]:
    with duckdb.connect() as db:
        lanes = {}
        for key, split in (
            ("mini", "qwen3coder_verified_minisweagent"),
            ("openHands", "qwen3coder_verified"),
        ):
            lanes[key] = analysis.rewind(
                db,
                files[f"{LAG}/{split}/trajectories.parquet"],
                files[f"{LAG}/{split}/patches.parquet"],
            )
        rows, groups, excluded = analysis.select(
            db, [file for url, file in files.items() if url.startswith(BENCH)]
        )
    comparison = analysis.grid(groups)
    result = {
        "edition": EDITION,
        "rewind": lanes,
        "race": analysis.race(rows, groups),
        "grid": comparison.cells,
    }
    raw = (
        json.dumps(result, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n"
    ).encode()
    supplement = {
        "editionSha256": storage.digest(raw),
        "blindSixtieths": analysis.blind_picks(groups),
        "tasks": comparison.tasks,
        "equalTaskGaps": comparison.equal_task_gaps,
    }
    return raw, storage.pretty(supplement), excluded


def _client() -> httpx2.Client:
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    return httpx2.Client(
        verify=context,
        headers={"User-Agent": "dataviz/1 (+https://github.com/eberkut/dataviz)"},
        timeout=httpx2.Timeout(60, connect=10),
        follow_redirects=True,
        max_redirects=5,
        event_hooks={"request": [_check_host]},
    )


def build() -> None:
    """Verify cached bytes before parsing. Never promote the generated candidate."""
    storage.candidate_path(OUTPUT)
    CACHE.mkdir(parents=True, exist_ok=True)
    files = {}
    sources = []
    with ExitStack() as stack:

        @cache
        def connected() -> httpx2.Client:
            return stack.enter_context(_client())

        for url in INPUTS:
            files[url], source = _source(connected, url)
            sources.append(source)
    raw, supplement, excluded = _derive(files)
    if raw != storage.read(REFERENCE):
        raise ValueError("Reproduction differs from the frozen edition")
    if supplement != storage.read(SUPPLEMENT):
        raise ValueError("Reproduction differs from the sensitivity analysis")
    manifest = {
        "schemaVersion": 1,
        "methodVersion": 1,
        "edition": EDITION,
        "sources": sources,
        "excluded": excluded,
        "output": {"path": "waiting.json", "bytes": len(raw), "sha256": storage.digest(raw)},
    }
    storage.replace(OUTPUT / "waiting.json", raw)
    storage.replace(OUTPUT / "manifest.json", storage.pretty(manifest))
