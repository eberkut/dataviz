"""Check the administrative identifiers and geometry used by local search."""

import json

import pytest

from dataviz.pipelines.weather import places

PLACE = {
    "code": "2A001",
    "nom": "L'Île",
    "codesPostaux": ["20100", "20000"],
    "centre": {"type": "Point", "coordinates": [8.9, 41.1]},
}


def test_search_keeps_homonyms_shared_postcodes_and_places_without_postcodes():
    rows = [
        PLACE,
        PLACE | {"code": "01002", "codesPostaux": ["01000"]},
        PLACE | {"code": "01001", "codesPostaux": ["01000"]},
        PLACE | {"code": "98412", "codesPostaux": []},
    ]
    index = places.compact(json.dumps(rows).encode())
    assert index == places.compact(json.dumps(rows[::-1]).encode())
    assert json.loads(index) == [
        ["01001", "L'Île", ["01000"], 8.9, 41.1],
        ["01002", "L'Île", ["01000"], 8.9, 41.1],
        ["2A001", "L'Île", ["20000", "20100"], 8.9, 41.1],
        ["98412", "L'Île", [], 8.9, 41.1],
    ]


@pytest.mark.parametrize(
    "change",
    [
        {"code": "2C001"},
        {"code": 1001},
        {"nom": "   "},
        {"codesPostaux": ["1000"]},
        {"codesPostaux": [10000]},
        {"centre": {"type": "Point", "coordinates": [-181, 50]}},
        {"centre": {"type": "Point", "coordinates": [50, 91]}},
        {"centre": {"type": "Point", "coordinates": [0, float("nan")]}},
        {"centre": {"type": "LineString", "coordinates": [0, 0]}},
    ],
)
def test_invalid_place(change):
    with pytest.raises(ValueError, match="validation error"):
        places.compact(json.dumps([PLACE | change]).encode())


@pytest.mark.parametrize("rows", [[], [PLACE, PLACE]])
def test_empty_or_ambiguous_source(rows):
    with pytest.raises(ValueError, match="commune identifiers"):
        places.compact(json.dumps(rows).encode())


def test_postcode_locates_the_district_and_city_stays_searchable():
    city = PLACE | {"code": "75056", "nom": "Paris", "codesPostaux": ["75016", "75116"]}
    district = city | {
        "code": "75116",
        "codeParent": "75056",
        "nom": "Paris 16e Arrondissement",
        "centre": {"type": "Point", "coordinates": [2.263, 48.8572]},
    }
    rows = json.loads(places.compact(json.dumps([district, city]).encode()))
    assert rows[0][:3] == ["75056", "Paris", []]
    assert rows[1] == ["75116", "Paris 16e Arrondissement", ["75016", "75116"], 2.263, 48.8572]
    for incomplete in [[district], [city | {"codesPostaux": ["75016"]}, district]]:
        with pytest.raises(ValueError, match="parent city"):
            places.compact(json.dumps(incomplete).encode())
