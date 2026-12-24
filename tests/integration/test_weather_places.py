"""Rebuild the local search index without contacting API Géo."""

import json
import subprocess
import sys

import pytest

from dataviz import storage
from dataviz.pipelines.weather import places


def test_commune_index_requires_the_reviewed_source(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    places.SOURCE.parent.mkdir(parents=True)
    raw = json.dumps(
        [
            {
                "nom": "Lanvéoc",
                "code": "29120",
                "codesPostaux": ["29160"],
                "centre": {"type": "Point", "coordinates": [-4.4434, 48.2764]},
            }
        ]
    ).encode()
    places.SOURCE.write_bytes(raw)
    monkeypatch.setattr(places, "SOURCE_SHA256", storage.digest(raw))
    places.main()
    saved = places.INDEX.read_bytes()
    assert saved == '[["29120","Lanvéoc",["29160"],-4.4434,48.2764]]'.encode()
    for changed in [raw + b" ", bytes(places.MAX_BYTES + 1)]:
        places.SOURCE.write_bytes(changed)
        with pytest.raises(ValueError, match="source changed"):
            places.main()
        assert places.INDEX.read_bytes() == saved


def test_missing_communes(tmp_path):
    result = subprocess.run(
        [sys.executable, "-m", "dataviz.pipelines.weather.places"],
        cwd=tmp_path,
        capture_output=True,
        check=False,
    )
    assert result.returncode != 0
    assert b"Expected a regular commune source file" in result.stderr
