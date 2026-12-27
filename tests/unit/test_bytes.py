"""Preserve original M-Lab comparisons when converting to integer units."""

import pytest

from dataviz.pipelines.bytes import snapshot as db
from dataviz.pipelines.bytes import source


def test_panel_precision():
    rows = {"FR": (1000, 1.0, 10.0), "GB": (1000, 1.2, 12.0)}
    months = [rows] * 12
    assert source._project(months)["GB"] == [(1000, 1_200_000, 12_000)] * 12
    assert source._comparison(rows["FR"], rows["GB"]) == (False, True, True, False, True, True)
    # Both a new tie and a new 20% gap would change the comparison.
    for rate in (1.0000001, 1.1999999):
        months[0] = {**rows, "GB": (1000, rate, 12.0)}
        with pytest.raises(ValueError, match="Rounding changes"):
            source._project(months)
    months[0] = {"GB": (999, 1.0000001, 12.0)}
    year = source._project(months)
    assert year["FR"][0] is None
    assert year["GB"][0] == (999, 1_000_000, 12_000)


def test_device_provenance():
    catalogue = db.Catalogue.model_validate_json((db.ACTIVE / "hardware.json").read_bytes())
    catalogue.devices[1].sources.append("missing")
    with pytest.raises(ValueError, match="source references"):
        catalogue.hardware()


def test_missing_opening_inputs():
    places: dict[str, db.Series] = {"FR": [(10_000, 20, 20)] * 12, "GB": [(10_000, 10, 10)] * 12}
    hardware = db.hardware()
    with pytest.raises(ValueError, match="coverage"):
        db.Bytes(edition=db.EDITION, hardware=hardware, places={"GB": places["GB"]})
    hardware[0] = hardware[1]
    with pytest.raises(ValueError, match="order"):
        db.Bytes(edition=db.EDITION, hardware=hardware, places=places)
    hardware = db.hardware()
    hardware[-3].standby = None
    with pytest.raises(ValueError, match="Incomplete specification"):
        db.Bytes(edition=db.EDITION, hardware=hardware, places=places)


def test_reference_cases():
    devices = {d.id: d for d in db.hardware()}
    disk, la, pa = devices["exosm"], devices["lto10la"], devices["lto10pa"]
    assert la.position is not None
    assert la.load is not None
    assert (la.position + la.load) * disk.rate * la.rate / (la.rate - disk.rate) == 67_760
    assert la.position + la.load + 100_000 / la.rate == 327
    assert pa.length is not None
    assert la.length is not None
    assert pa.length - la.length == 302
    assert 1000 * (pa.gb / pa.rate - la.gb / la.rate) == 25_000
    assert [1000 * d.gb / d.rate for d in devices.values() if d.family == "ibm"] == [
        7500,
        7000,
        6250,
        6400,
    ]
