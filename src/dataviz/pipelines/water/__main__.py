"""Reproduce the fixed water accounts independently of the site build."""

from pathlib import Path
from typing import Annotated

import typer

from dataviz import storage

from . import snapshot, source

app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)
Location = Annotated[Path, typer.Option()]


@app.command()
def fetch(archive: Location) -> None:
    """Download the detailed workbook to a new directory and check its digest."""
    source.acquire(archive)


@app.command()
def replay(archive: Location, output: Location) -> None:
    """Rebuild offline and compare every pair before writing a separate candidate."""
    storage.candidate_path(output)
    if output.exists():
        raise ValueError("Choose a new candidate directory")
    _, selected = snapshot.load()
    raw = source.transform(archive).encode()
    if raw != selected:
        raise ValueError("Water replay differs from the selected edition")
    output.mkdir(parents=True)
    storage.replace(output / "water.json", raw)
    storage.replace(output / "manifest.json", snapshot.manifest(raw))
    typer.echo(storage.digest(raw))


if __name__ == "__main__":
    app()
