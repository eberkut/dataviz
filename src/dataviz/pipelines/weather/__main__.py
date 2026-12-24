"""Read-only weather feasibility checks. The output is never a Pages input."""

import json
from pathlib import Path
from typing import Annotated, Literal

import typer

from dataviz import storage
from dataviz.pipelines.weather import batch, report, source, study

app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)
Location = Annotated[Path, typer.Option()]


def destination(path: Path) -> Path:
    root = Path(".local/weather").absolute()
    if path.absolute() != path.resolve() or root not in path.resolve().parents:
        raise ValueError("Write weather evidence below .local/weather/")
    return path


@app.command()
def inventory(
    scope: Annotated[Literal["smoke", "national", "inventory"], typer.Option()],
    output: Location,
) -> None:
    target = destination(output)
    result = source.discover(scope)
    storage.replace(target, storage.pretty(result))
    typer.echo(json.dumps(result["groups"]))


@app.command()
def group(inventory: Location, code: Annotated[str, typer.Option()], output: Location) -> None:
    batch.process(inventory, code, destination(output))


@app.command()
def collect(
    inventory: Location, groups: Location, output: Location, *, smoke_only: bool = False
) -> None:
    target = destination(output)
    result = report.collect(inventory, groups, smoke_only=smoke_only)
    storage.replace(target, storage.pretty(result))


@app.command()
def replay_study(groups: Location, metadata: Location, output: Location) -> None:
    study.reproduce(groups, metadata, destination(output))


@app.command()
def check_study() -> None:
    for site in study.manifest(study.STUDY).sites:
        study.read_days(study.STUDY, site)


if __name__ == "__main__":
    app()
