"""Protect the fixed research edition independently of the refreshable price data."""

import json
import shutil
from pathlib import Path

import pytest
from pydantic import ValidationError

from dataviz import catalog, storage
from dataviz.pipelines.waiting import snapshot


def test_research_contract():
    assert Path("schemas/waiting.json").read_bytes() == storage.pretty(
        snapshot.Waiting.model_json_schema()
    )
    _, example = catalog.resolve("fixtures")
    _, selected = catalog.resolve("production")
    assert example["waiting"] == selected["waiting"]
    data = json.loads(selected["waiting"].raw)
    data["race"]["cases"][0]["prompt"] = "excluded"
    with pytest.raises(ValidationError):
        snapshot.Waiting.model_validate_json(storage.pretty(data))


def test_research_digest_chain(tmp_path, monkeypatch):
    shutil.copytree("data", tmp_path / "data")
    monkeypatch.chdir(tmp_path)
    payload = snapshot.ROOT / "waiting.json"
    payload.write_bytes(payload.read_bytes() + b"\n")
    with pytest.raises(ValueError, match="differs from manifest"):
        snapshot.load()
    manifest = snapshot.ROOT / "manifest.json"
    manifest.write_bytes(manifest.read_bytes() + b"\n")
    with pytest.raises(ValueError, match="edition reference"):
        snapshot.load()
