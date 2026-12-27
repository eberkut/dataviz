"""Acquire public summaries or replay a verified local archive."""

from pathlib import Path
from typing import Annotated

import typer

from dataviz import storage

from . import snapshot, source

app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)
Location = Annotated[Path, typer.Option()]


@app.command()
def fetch(archive: Location) -> None:
    """Download and verify the twelve M-Lab country summaries in a new directory."""
    source.acquire(archive)


@app.command()
def replay(archive: Location, output: Location) -> None:
    """Write a separate candidate without reading or changing the active edition."""
    storage.candidate_path(output)
    if output.exists():
        raise ValueError("Choose a new candidate directory")
    raw = source.transform(archive).encode()
    output.mkdir(parents=True)
    storage.replace(output / "bytes.json", raw)
    storage.replace(output / "manifest.json", snapshot.manifest(raw))
    typer.echo(storage.digest(raw))


if __name__ == "__main__":
    app()
