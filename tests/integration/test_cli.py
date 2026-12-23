"""Test the installed entry point, including failures visible to automation."""

import json
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from pathlib import Path


def invoke(root: Path, *args: str):
    return subprocess.run(  # noqa: S603 - installed interpreter and fixed test arguments
        [sys.executable, "-m", "dataviz", *args],
        cwd=root,
        text=True,
        capture_output=True,
        check=False,
        timeout=30,
    )


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        (None, "Unsafe or missing input"),
        ('{"edition":"DO_NOT_ECHO"}', "Invalid dataset"),
    ],
)
def test_invalid_input_fails_without_exposing_values(tmp_path, payload, message):
    if payload is not None:
        fixture = tmp_path / "tests/fixtures/prices.json"
        fixture.parent.mkdir(parents=True)
        fixture.write_text(payload)
    result = invoke(tmp_path, "prepare", "--profile", "fixtures")
    assert result.returncode == 1
    assert message in result.stderr
    assert "Traceback" not in result.stderr
    assert "DO_NOT_ECHO" not in result.stderr
    assert not result.stdout
    assert not (tmp_path / "web/.prepared").exists()


def test_unsupported_active_dataset(tmp_path):
    index = tmp_path / "data/snapshots.json"
    index.parent.mkdir()
    index.write_text(json.dumps({"schemaVersion": 1, "active": {"unknown": {}}}))
    result = invoke(
        tmp_path, "prepare", "--profile", "production", "--manifest", "data/snapshots.json"
    )
    assert result.returncode == 1
    assert "Unsupported active dataset" in result.stderr
    assert not (tmp_path / "web/.prepared").exists()
