"""Acquire or reproduce the frozen FIGARO edition without changing selected files."""

import json
from itertools import product
from pathlib import Path
from typing import Annotated

import typer

from dataviz import storage

from . import snapshot, source

app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)
Location = Annotated[Path, typer.Option()]
REPLAY_LIMIT = 1e-8


@app.command()
def fetch(archive: Location) -> None:
    """Save both Eurostat sources in a new directory and check their digests."""
    source.acquire(archive)


def _difference(actual: snapshot.Figaro, expected: snapshot.Figaro) -> float:
    maximum = 0.0
    for year, sector, country in product(snapshot.YEARS, snapshot.SECTORS, snapshot.EU):
        left = actual.accounts[year][sector][country]
        right = expected.accounts[year][sector][country]
        maximum = max(
            maximum,
            abs(left.direct - right.direct),
            abs(left.tax - right.tax),
            abs(left.output_bn - right.output_bn),
            *(abs(left.va[code] - right.va[code]) for code in snapshot.ORIGINS),
        )
    return maximum


@app.command()
def replay(archive: Location, output: Location) -> None:
    """Rebuild offline and compare every value before writing a separate candidate."""
    storage.candidate_path(output)
    if output.exists():
        raise ValueError("Choose a new candidate directory")
    _, selected = snapshot.load()
    result = source.transform(archive)
    difference = _difference(result, snapshot.Figaro.model_validate_json(selected))
    if difference > REPLAY_LIMIT:
        raise ValueError(f"FIGARO replay differs from selected edition by {difference}")
    raw = result.encode()
    output.mkdir(parents=True)
    storage.replace(output / "figaro.json", raw)
    storage.replace(output / "manifest.json", snapshot.manifest(raw))
    typer.echo(json.dumps({"maxDifference": difference, "sha256": storage.digest(raw)}))


if __name__ == "__main__":
    app()
