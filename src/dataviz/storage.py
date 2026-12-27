"""Filesystem operations shared by candidate validation and static publication."""

import json
import subprocess
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING

from pydantic import BaseModel, ConfigDict, Field

if TYPE_CHECKING:
    from collections.abc import Generator

MAX_FILE_BYTES = 2_000_000
INDEX = Path("data/snapshots.json")
PREPARED = Path("web/.prepared")


def digest(raw: bytes) -> str:
    return sha256(raw).hexdigest()


def pretty(value: object) -> bytes:
    return (json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode()


def revision() -> str | None:
    proc = subprocess.run(
        ["git", "rev-parse", "--verify", "HEAD"],  # noqa: S607 - use Git from PATH
        capture_output=True,
        check=False,
    )
    return proc.stdout.decode().strip() if proc.returncode == 0 else None


class Pipeline(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    commit: str | None = Field(pattern=r"^[a-f0-9]{40}$")
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")

    @classmethod
    def record(cls, source: str, commit: str | None) -> Pipeline:
        """Only credit a Git revision if it contains the exact transform used."""
        path = Path(source)
        raw = path.read_bytes()
        identity = cls(commit=commit, sha256=digest(raw))
        if commit:
            relative = path.relative_to(Path(__file__).parents[1]).as_posix()
            blob = subprocess.run(  # noqa: S603 - commit is a validated full Git object ID
                ["git", "--no-pager", "show", f"{commit}:src/{relative}"],  # noqa: S607 - use Git from PATH
                capture_output=True,
                check=False,
            )
            if blob.returncode or blob.stdout != raw:
                identity.commit = None
        return identity

    def verify(self, source: str) -> None:
        if self != self.record(source, self.commit):
            raise ValueError("Candidate transform differs from the local source or recorded commit")


def read(path: Path) -> bytes:
    if (
        path.absolute() != path.resolve()
        or not path.is_file()
        or path.stat().st_size > MAX_FILE_BYTES
    ):
        raise ValueError(f"Unsafe or missing input {path.name}")
    return path.read_bytes()


def replace(path: Path, raw: bytes) -> None:
    if path.absolute() != path.resolve():
        raise ValueError("Unsafe output")
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=path.parent) as tmp:
        item = Path(tmp) / path.name
        item.write_bytes(raw)
        item.replace(path)


def candidate_path(folder: Path) -> None:
    if (
        folder.absolute() != folder.resolve()
        or not folder.resolve().is_relative_to(Path(".local/candidate").absolute())
        or folder.resolve() == Path(".local/candidate").absolute()
    ):
        raise ValueError("Select a directory below .local/candidate/")


@contextmanager
def promotion_lock() -> Generator[None]:
    lock = Path(".local/promotion.lock")
    lock.mkdir()
    try:
        yield
    finally:
        lock.rmdir()


def _unique_keys(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate key in snapshot index")
    return result


def selection(raw: bytes | None = None) -> dict:
    index = json.loads(read(INDEX) if raw is None else raw, object_pairs_hook=_unique_keys)
    if (
        not isinstance(index, dict)
        or set(index) != {"schemaVersion", "active"}
        or type(index["schemaVersion"]) is not int
        or index["schemaVersion"] != 1
        or not isinstance(index["active"], dict)
    ):
        raise ValueError("Invalid snapshot index")
    return index


def selected_manifest(folder: Path, edition: str, label: str) -> bytes:
    """Check a fixed edition before its pipeline validates the payload and provenance."""
    path = folder / "manifest.json"
    raw = read(path)
    expected = {"edition": edition, "manifest": str(path), "sha256": digest(raw)}
    if selection()["active"].get(folder.name) != expected:
        raise ValueError(f"Invalid {label} edition reference")
    return raw


@contextmanager
def install(
    project: str, reference: dict, changes: dict[Path, tuple[bytes, bytes]]
) -> Generator[None]:
    """Under the promotion lock, install (prior, reviewed) pairs and roll back on failed checks."""
    index = read(INDEX)
    updated = selection(index)
    updated["active"][project] = reference
    try:
        for path, (_, current) in changes.items():
            replace(path, current)
        replace(INDEX, pretty(updated))
        yield
    except BaseException:
        for path, (prior, _) in changes.items():
            replace(path, prior)
        replace(INDEX, index)
        raise
