"""Measure the shared-week decision using frozen offline observations."""

import json
from pathlib import Path

from dataviz.pipelines.prices.source import counts


def test_matched_comparison(benchmark):
    data = json.loads(Path("tests/fixtures/prices.json").read_bytes())
    loose, net = (series["values"] for series in data["series"][:2])
    assert benchmark(counts, net, 25, loose) == (13, 17)
