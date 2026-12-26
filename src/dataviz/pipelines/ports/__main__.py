"""Acquire public quarterly archives and review annual port candidates."""

import json
from pathlib import Path
from typing import Annotated

import typer

from . import snapshot, source

app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)
Location = Annotated[Path, typer.Option()]
Cutoff = Annotated[int, typer.Option(help="Last complete calendar year")]


@app.command()
def fetch(archive: Location, through: Cutoff) -> None:
    """Save Eurostat tables and labels in a new directory."""
    source.acquire(archive, through)


@app.command()
def refresh(output: Location, through: Cutoff, archive: Path | None = None) -> None:
    """Compare new inputs with the active edition. Keep downloads with --archive."""
    typer.echo(json.dumps(snapshot.refresh(output, through=through, archive=archive)))


@app.command()
def replay(archive: Location, output: Location) -> None:
    """Check all input digests before reproducing the selected edition offline."""
    typer.echo(json.dumps(snapshot.refresh(output, archive=archive)))


@app.command()
def validate(candidate: Location) -> None:
    typer.echo(json.dumps(snapshot.validate(candidate)))


@app.command()
def promote(
    candidate: Location,
    previous: Annotated[str, typer.Option()],
    expected: Annotated[str, typer.Option()],
) -> None:
    typer.echo("Updated" if snapshot.promote(candidate, previous, expected) else "Unchanged")


if __name__ == "__main__":
    app()
