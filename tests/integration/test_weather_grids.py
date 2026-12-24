"""Check the six reference grids against independently counted dry starts."""

import gzip
import json

import numpy as np
import pytest

from dataviz import storage
from dataviz.pipelines.weather import assets
from dataviz.pipelines.weather import observations as obs
from dataviz.pipelines.weather.contract import Site, read_grid


def test_reference_windows():
    _, raw, files = assets.prepare(fixtures=True)
    grids = {}
    for site in json.loads(raw)["sites"]:
        grid = gzip.decompress(files["stations/" + site["file"]])
        grids[site["id"]] = np.frombuffer(grid, dtype=np.uint8).reshape(obs.DAYTIME.shape)[
            obs.JANUARY
        ]
    lanveoc = grids["29120001"]
    assert np.count_nonzero(lanveoc >= 3) == 12_580
    assert not (lanveoc < 3).all(axis=1).any()
    assert lanveoc.all()
    # Independent reference, direct slicing rather than prefix sums.
    dry = (lanveoc == 1) | (lanveoc == 3)
    starts = np.stack([dry[:, i : i + 30].all(axis=1) for i in range(61)], axis=1)
    assert starts[:, 10].sum() == 90
    assert starts[:, 10:21].any(axis=1).sum() == 97
    assert starts[:, :21].any(axis=1).sum() == 103
    assert starts.any(axis=1).sum() == 121
    fixed = starts.sum(axis=0)
    assert fixed.max() == 95
    assert fixed.argmax() == 34
    assert (starts[:, 34] & ~starts[:, 10]).sum() == 20
    assert (starts[:, 10] & ~starts[:, 34]).sum() == 15
    assert starts[7 * (2023 - 2006) + 6].nonzero()[0].tolist() == [21]
    complete = {key: grid.all(axis=1) for key, grid in grids.items()}
    assert {key: days.sum() for key, days in complete.items()} == {
        "29120001": 140,
        "29168001": 102,
        "29163003": 132,
        "22016001": 119,
        "29075001-2006": 77,
        "29075001-2016": 63,
    }
    assert not (complete["29075001-2006"] & complete["29075001-2016"]).any()
    assert (complete["29163003"] & complete["22016001"]).sum() == 111


def test_payload_limit():
    site = json.loads((assets.FIXTURES / "manifest.json").read_bytes())["sites"][0]
    site["bytes"] = 149_999
    assert Site.model_validate_json(json.dumps(site)).size == 149_999
    site["bytes"] = 150_000
    with pytest.raises(ValueError, match="less than 150000"):
        Site.model_validate_json(json.dumps(site))


def test_binary_guards(tmp_path):
    record = json.loads((assets.FIXTURES / "manifest.json").read_bytes())["sites"][-1]
    site = Site.model_validate_json(json.dumps(record))
    path = tmp_path / site.file
    path.write_bytes(b"")
    with pytest.raises(ValueError, match="digest"):
        read_grid(tmp_path, site)
    for data, message in [
        (b"\x00" * (obs.DAYTIME.size + 1), "grid"),
        (b"\x05" * obs.DAYTIME.size, "grid"),
        (b"\x01" * obs.DAYTIME.size, "outside"),
    ]:
        payload = gzip.compress(data)
        path.write_bytes(payload)
        changed = site.model_copy(update={"size": len(payload), "sha256": storage.digest(payload)})
        with pytest.raises(ValueError, match=message):
            read_grid(tmp_path, changed)
