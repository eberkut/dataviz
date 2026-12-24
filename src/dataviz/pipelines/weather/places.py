"""Build the local commune search index from a reviewed API Géo response."""

import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from dataviz import storage

SOURCE = Path(".local/weather/all-places-source.json")
INDEX = Path(".local/weather/places.json")
SOURCE_SHA256 = "1360c23593d231ef14f27421490ac0a3f8e60db04b01d1dd6b2ac58c08ee0f90"
MAX_BYTES = 5_000_000
type Code = Annotated[str, Field(pattern=r"^(?:[0-9]{2}|2[AB])[0-9]{3}$")]


class Centre(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False)
    type: Literal["Point"]
    coordinates: tuple[
        Annotated[float, Field(ge=-180, le=180)],
        Annotated[float, Field(ge=-90, le=90)],
    ]


class Place(BaseModel):
    model_config = ConfigDict(strict=True, str_strip_whitespace=True)
    code: Code
    parent: Code | None = Field(default=None, alias="codeParent")
    name: str = Field(alias="nom", min_length=1)
    postcodes: set[Annotated[str, Field(pattern=r"^[0-9]{5}$")]] = Field(alias="codesPostaux")
    centre: Centre


def compact(raw: bytes) -> bytes:
    """Keep distinct places even where names, postcodes or both coincide."""
    places = TypeAdapter(list[Place]).validate_json(raw)
    by_code = {p.code: p for p in places}
    if not places or len(by_code) != len(places):
        raise ValueError("Missing or repeated commune identifiers")
    # A postcode in Paris, Lyon or Marseille should locate the district. Name
    # searches can still choose the centre for the whole city.
    districts: dict[str, set[str]] = {}
    for place in places:
        if place.parent:
            districts.setdefault(place.parent, set()).update(place.postcodes)
    for code, codes in districts.items():
        city = by_code.get(code)
        if not city or city.parent or city.postcodes != codes:
            raise ValueError("District postcodes do not match the parent city")
    rows = [
        (p.code, p.name, [] if p.code in districts else sorted(p.postcodes), *p.centre.coordinates)
        for p in sorted(places, key=lambda p: p.code)
    ]
    return json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode()


def main() -> None:
    if SOURCE.absolute() != SOURCE.resolve() or not SOURCE.is_file():
        raise ValueError("Expected a regular commune source file")
    with SOURCE.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES or storage.digest(raw) != SOURCE_SHA256:
        raise ValueError("Commune source changed. Review the new edition before rebuilding.")
    storage.replace(INDEX, compact(raw))


if __name__ == "__main__":
    main()
