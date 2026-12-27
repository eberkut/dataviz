"""Water source precision, pairing and coverage rules."""

import json

import pytest

from dataviz.pipelines.water import snapshot as db
from dataviz.pipelines.water import source as s


def test_source_checks():
    row = ["Rhin", "Canaux", "Août", "1.25"]
    with pytest.raises(ValueError, match="column D"):
        s._records([["Bassin Versant", "Secteur", "Mois", "2050"]])
    with pytest.raises(ValueError, match="unknown"):
        s._records([s.HEADER, row])
    row[2] = "Aout"
    with pytest.raises(ValueError, match="Duplicate"):
        s._records([s.HEADER, row, row])
    with pytest.raises(ValueError, match="keys differ"):
        s._join(s._records([s.HEADER, row]), {})
    row[3] = "1.25000000000004"
    assert s._records([s.HEADER, row]) == {("Rhin", "Canaux", "Aout"): 125}
    row[3] = "1.251"
    with pytest.raises(ValueError, match="precision"):
        s._records([s.HEADER, row])


def test_reject_incomplete_or_impossible_accounts():
    basins = {
        basin: [
            None if use == "Energie" and not energy else [[0, 0] for _ in range(12)]
            for use in db.USES
        ]
        for basin, energy in db.HAS_ENERGY.items()
    }
    data = {"edition": db.EDITION, "basins": basins}
    canals = basins["Corse"][0]
    assert canals is not None
    canals[0] = [1, 2]
    with pytest.raises(ValueError, match="Consumption exceeds"):
        db.Water.model_validate_json(json.dumps(data))
    canals.pop(0)
    with pytest.raises(ValueError, match="at least 12"):
        db.Water.model_validate_json(json.dumps(data))
    basins["Corse"][0] = None
    with pytest.raises(ValueError, match="coverage"):
        db.Water.model_validate_json(json.dumps(data))
