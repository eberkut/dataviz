"""Resolve the selected JSON editions for both preparation and independent site checks."""

from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Literal

from . import storage
from .pipelines.prices import snapshot as prices
from .pipelines.waiting import snapshot as waiting

if TYPE_CHECKING:
    from collections.abc import Callable

type Profile = Literal["fixtures", "production"]


@dataclass(frozen=True)
class Dataset:
    edition: str
    raw: bytes
    supplement: bytes | None = None

    @property
    def sha256(self) -> str:
        return storage.digest(self.raw)


def _prices(profile: Profile) -> Dataset:
    if profile == "production":
        snapshot, raw, _ = prices.load()
    else:
        raw = storage.read(Path("tests/fixtures/prices.json"))
        snapshot = prices.parse(raw, fixtures=True)
    return Dataset(snapshot.edition, raw)


def _waiting(_profile: Profile) -> Dataset:
    return Dataset(waiting.EDITION, *waiting.load())


LOADERS: dict[str, Callable[[Profile], Dataset]] = {"prices": _prices, "waiting": _waiting}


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
