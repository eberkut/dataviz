"""Resolve the selected JSON editions for both preparation and independent site checks."""

from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Literal

from . import storage
from .pipelines.bytes import snapshot as byte_data
from .pipelines.figaro import snapshot as figaro
from .pipelines.materials import snapshot as materials
from .pipelines.ports import snapshot as ports
from .pipelines.prices import snapshot as prices
from .pipelines.waiting import snapshot as waiting
from .pipelines.water import snapshot as water
from .pipelines.weather import assets as weather

if TYPE_CHECKING:
    from collections.abc import Callable

type Profile = Literal["fixtures", "production"]


@dataclass(frozen=True)
class Dataset:
    edition: str
    raw: bytes
    supplement: bytes | None = None
    files: dict[str, bytes] = field(default_factory=dict)

    @property
    def sha256(self) -> str:
        return storage.digest(self.raw)


def _bytes(_profile: Profile) -> Dataset:
    return Dataset(*byte_data.load())


def _figaro(_profile: Profile) -> Dataset:
    return Dataset(*figaro.load())


def _materials(_profile: Profile) -> Dataset:
    return Dataset(*materials.load())


def _ports(_profile: Profile) -> Dataset:
    return Dataset(*ports.load())


def _prices(profile: Profile) -> Dataset:
    if profile == "production":
        snapshot, raw, _ = prices.load()
    else:
        raw = storage.read(Path("tests/fixtures/prices.json"))
        snapshot = prices.parse(raw, fixtures=True)
    return Dataset(snapshot.edition, raw)


def _waiting(_profile: Profile) -> Dataset:
    return Dataset(waiting.EDITION, *waiting.load())


def _water(_profile: Profile) -> Dataset:
    return Dataset(*water.load())


def _weather(profile: Profile) -> Dataset:
    edition, raw, files = weather.prepare(fixtures=profile == "fixtures")
    return Dataset(edition, raw, files=files)


LOADERS: dict[str, Callable[[Profile], Dataset]] = {
    "prices": _prices,
    "waiting": _waiting,
    "water": _water,
    "weather": _weather,
    "materials": _materials,
    "ports": _ports,
    "figaro": _figaro,
    "bytes": _bytes,
}


def resolve(profile: Profile) -> tuple[dict, dict[str, Dataset]]:
    if profile == "production" and storage.selection()["active"].keys() != LOADERS.keys():
        raise ValueError("Unsupported active dataset")
    datasets = {key: load(profile) for key, load in LOADERS.items()}
    index = {
        "profile": profile,
        "revision": storage.revision() or "local",
        "datasets": {
            key: {"edition": data.edition, "sha256": data.sha256} for key, data in datasets.items()
        },
    }
    for key, data in datasets.items():
        if data.supplement is not None:
            index["datasets"][key]["supplementSha256"] = storage.digest(data.supplement)
    return index, datasets
