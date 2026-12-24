"""Prepare and inspect a candidate before selecting an annual edition."""

import json
from datetime import date
from pathlib import Path
from typing import Annotated

import typer

from . import snapshot

app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)
Location = Annotated[Path, typer.Option()]


@app.command()
def refresh(output: Location) -> None:
    typer.echo(json.dumps(snapshot.refresh(output)))


@app.command()
def replay(archive: Location, retrieved: Annotated[str, typer.Option()], output: Location) -> None:
    """Rebuild from the two saved bulk tables and their original UTC retrieval date."""
    typer.echo(
        json.dumps(snapshot.refresh(output, replay=(archive, date.fromisoformat(retrieved))))
    )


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
