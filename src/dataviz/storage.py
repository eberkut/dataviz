"""Filesystem operations shared by candidate validation and static publication."""

import json
import subprocess
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING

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
