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


@pytest.mark.parametrize(
    ("path", "replacement", "message"),
    [
        (("rewind", "mini", 0), [1, 2], "Grade changes"),
        (("rewind", "openHands", 0), [4, 2, 2], "Grade changes"),
        (("race", "cases", 0, "attempts", 1, 0), 1, "Finish times"),
        (("race", "cases", 0, "attempts", 0, 0), 0, "greater than"),
        (("race", "cases", 1, "task"), "chess-best-move", "unique"),
        (("race", "byDelay", 2), 0, "Deadline successes"),
        (("race", "byDelay", 30), 4984, "Deadline successes"),
        (("grid", 0, 0), [1, 0, 0, 3, 0, 0, 0], "Every run"),
        (("grid", 0, 0), [0, 1, 0, 163939, 0, 0, 0], "symmetric"),
        (("grid", 1, 0), [0] * 7, "four comparisons"),
        (("grid", 1, 0), [1, 0, 0, 0, 0, 0, 0], "four comparisons"),
        (("grid", 1, 1), [1, 3, 0, 0, 0, 0, 0], "eligible pairs"),
        (("grid", 10, 10), [0, 0, 0, 65560, -1, 1, 0], "longer horizon"),
        (("grid", 1, 0, 4), 100, "interval"),
        (("grid", 1, 0, 6), 10000, "omission"),
        (("grid", 1, 2, 6), 1, "omission"),
    ],
)
def test_incoherent_edition(path, replacement, message):
    data = json.loads(storage.read(snapshot.ROOT / "waiting.json"))
    target = data
    for part in path[:-1]:
        target = target[part]
    target[path[-1]] = replacement
    with pytest.raises(ValidationError, match=message):
        snapshot.Waiting.model_validate_json(storage.pretty(data))


@pytest.mark.parametrize(
    "change",
    [
        (-1, 1, 1, -1),  # Both falls, each strategy keeps its total.
        (1, -1, -1, 1),  # Neither rises, each strategy keeps its total.
        (0, -1, 1, 0),  # Waiting loses a pass.
        (0, 1, -1, 0),  # Restarting loses a pass.
    ],
)
def test_deadline_cannot_undo_success(change):
    data = json.loads(storage.read(snapshot.ROOT / "waiting.json"))
    row = data["grid"][10]
    row[10][:4] = [n + delta for n, delta in zip(row[9][:4], change, strict=True)]
    with pytest.raises(ValidationError, match="longer horizon"):
        snapshot.Waiting.model_validate_json(storage.pretty(data))


def test_rehashed_payload_still_requires_matching_analysis(tmp_path, monkeypatch):
    shutil.copytree("data", tmp_path / "data")
    monkeypatch.chdir(tmp_path)
    payload = snapshot.ROOT / "waiting.json"
    manifest = snapshot.ROOT / "manifest.json"
    index = storage.selection()
    record = json.loads(manifest.read_bytes())
    data = json.loads(payload.read_bytes())
    for lane, message in (([5, 3, 1], "Grade changes"), ([5, 1, 3, 5], "another edition")):
        data["rewind"]["mini"][0] = lane
        raw = storage.pretty(data)
        payload.write_bytes(raw)
        record["output"].update(sha256=storage.digest(raw), bytes=len(raw))
        manifest.write_bytes(storage.pretty(record))
        index["active"]["waiting"]["sha256"] = storage.digest(manifest.read_bytes())
        storage.INDEX.write_bytes(storage.pretty(index))
        with pytest.raises(ValueError, match=message):
            snapshot.load()


@pytest.mark.parametrize(
    ("field", "index", "replacement", "message"),
    [
        ("tasks", 0, 88, "Represented tasks"),
        ("tasks", 1, 1, "Represented tasks"),
        ("equalTaskGaps", 0, [1.0] * 45, "tie"),
        ("blindSixtieths", 0, 0, "Blind selection"),
        ("blindSixtieths", 5, 0, "Blind selection"),
        ("blindSixtieths", 5, 4683 * 60, "Blind selection"),
    ],
)
def test_incoherent_sensitivity(field, index, replacement, message):
    edition = snapshot.Waiting.model_validate_json(storage.read(snapshot.ROOT / "waiting.json"))
    data = json.loads(storage.read(snapshot.ROOT / "sensitivity.json"))
    data[field][index] = replacement
    analysis = snapshot.Sensitivity.model_validate_json(storage.pretty(data))
    with pytest.raises(ValueError, match=message):
        analysis.check_against(edition)
