"""Local data and publication commands."""

import json
from pathlib import Path
from typing import Annotated, Literal

import httpx2
import typer
from pydantic import ValidationError

from dataviz import catalog, publication, storage
from dataviz.pipelines.prices import snapshot as db

REFRESHERS = {"prices": db.refresh}

app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False)
Candidate = Annotated[Path, typer.Option(help="Candidate directory below .local/candidate/")]


@app.command()
def refresh(project: Literal["prices"], output: Annotated[Path, typer.Option()]) -> None:
    """Fetch RNM exports and compare a separate candidate with the selected edition."""
    typer.echo(json.dumps(REFRESHERS[project](output), indent=2))


@app.command()
def validate(candidate: Candidate) -> None:
    """Report changed observations, coverage and review digests."""
    typer.echo(json.dumps(db.validate(candidate), indent=2))


@app.command()
def promote(
    candidate: Candidate,
    previous: Annotated[str, typer.Option(help="Reviewed prior manifest SHA-256")],
    digest: Annotated[str, typer.Option(help="Reviewed candidate manifest SHA-256")],
) -> None:
    """Replace local data files after review. Does not stage or publish."""
    typer.echo(
        "Updated local selection" if db.promote(candidate, previous, digest) else "No change"
    )


@app.command()
def waiting() -> None:
    """Reproduce the dated coding-agent edition in a separate candidate directory."""
    from dataviz.pipelines.waiting.reproduce import build  # noqa: PLC0415

    build()


@app.command()
def prepare(
    profile: Annotated[Literal["fixtures", "production"], typer.Option()],
    manifest: Path | None = None,
) -> None:
    """Materialize validated editions for Astro without network access."""
    if profile == "production":
        if manifest != storage.INDEX:
            raise ValueError(f"Specify --manifest {storage.INDEX}")
    elif manifest is not None:
        raise ValueError("Fixtures do not accept a manifest")
    index, datasets = catalog.resolve(profile)
    for key, data in datasets.items():
        storage.replace(storage.PREPARED / f"{key}.json", data.raw)
        for name, payload in data.files.items():
            storage.replace(storage.PREPARED / f"{key}-assets" / name, payload)
        if data.supplement is not None:
            storage.replace(storage.PREPARED / f"{key}.supplement.json", data.supplement)
    storage.replace(storage.PREPARED / "build.json", storage.pretty(index))
    typer.echo(f"Prepared {profile} datasets: {', '.join(datasets)}")


@app.command()
def check_site(*, require_commit: bool = False) -> None:
    """Check production output against approved data, routes and asset budgets."""
    typer.echo(json.dumps(publication.check(require_commit=require_commit), indent=2))


if __name__ == "__main__":
    try:
        app()
    except ValidationError as exc:
        typer.echo(f"Invalid dataset ({exc.error_count()} errors)", err=True)
        raise SystemExit(1) from None
    except (ValueError, OSError, KeyError, TypeError, httpx2.HTTPError) as exc:
        typer.echo(f"Validation or acquisition failed: {exc}", err=True)
        raise SystemExit(1) from None
