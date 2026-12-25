"""Check public instructions as data. Never execute commands from Markdown."""

import json
import re
import shlex
from datetime import date
from pathlib import Path
from urllib.parse import unquote, urlsplit

import pytest
from typer.core import TyperGroup
from typer.main import get_command

from dataviz import storage
from dataviz.__main__ import app
from dataviz.pipelines.prices.snapshot import parse
from dataviz.pipelines.prices.source import counts
from dataviz.pipelines.waiting.reproduce import REFERENCE

ROOT = Path.cwd()
DOCUMENTS = [
    Path("README.md"),
    Path("CONTRIBUTING.md"),
    Path("AGENTS.md"),
    *sorted(Path("docs").rglob("*.md")),
    *sorted(Path("data").rglob("README.md")),
]


def check_links(document: Path):
    for url in re.findall(r"\]\(([^)]+)\)", document.read_text()):
        link = urlsplit(url)
        if link.scheme:
            assert link.scheme == "https" or link.hostname == "localhost"
            continue
        target = (
            (document.parent / unquote(link.path)).resolve() if link.path else document.resolve()
        )
        assert target.is_relative_to(ROOT), url
        assert target.is_dir() if link.path.endswith("/") else target.is_file(), url
        if link.fragment:
            headings = re.findall(r"^#+ (.+)$", target.read_text(), re.MULTILINE)
            assert unquote(link.fragment) in {
                re.sub(r"[^\w -]", "", h.lower()).replace(" ", "-") for h in headings
            }, url


@pytest.mark.parametrize("document", DOCUMENTS)
def test_links(document):
    check_links(document)


def test_bad_link(tmp_path):
    file = ROOT / "README.md"
    note = tmp_path / "broken.md"
    for target in ("missing.md", str(file) + "#nonexistent-anchor"):
        note.write_text(f"[bad]({target})")
        with pytest.raises(AssertionError):
            check_links(note)


def test_cli_and_npm_examples():
    text = "\n".join(doc.read_text() for doc in DOCUMENTS)
    cli = get_command(app)
    assert isinstance(cli, TyperGroup)
    scripts = json.loads(Path("web/package.json").read_text())["scripts"]
    examples = re.findall(r"uv run python -m dataviz ([^\x60\n]+)", text)
    seen = set()
    for example in examples:
        name, *args = shlex.split(example)
        sub = cli.commands[name]
        with sub.make_context(name, args):
            seen.add(name)
    assert seen == set(cli.commands)
    used = set(re.findall(r"npm --prefix web run ([\w:-]+)", text))
    assert used == set(scripts) - {"test:live"}


def test_price_method_example():
    method = Path("docs/methodology/prices.md").read_text()
    exercise = method.split("## Reproduce the June example", 1)[1].split("\n## ", 1)[0]
    fixture = parse(Path("tests/fixtures/prices.json").read_bytes(), fixtures=True)
    packs = [list(map(list, s.values)) for s in fixture.series[:2]]
    expected = []
    for premium, matched in [(0, True), (25, True), (25, False), (0, False)]:
        for i, pack in enumerate(packs):
            numerator, total = counts(pack, premium, packs[1 - i] if matched else None)
            expected.append(f"{numerator}/{total}")
    assert re.findall(r"\b\d+/\d+\b", exercise) == expected
    week = fixture.weeks.index(date(2023, 6, 15))
    domestic, foreign = packs[0][week]
    french, imported = packs[1][week]
    assert domestic is not None
    assert foreign is not None
    assert domestic - foreign == 2
    assert french is not None
    assert imported is not None
    paired = fixture.weeks.index(date(2026, 6, 4))
    loose, loose_import = packs[0][paired]
    net, net_import = packs[1][paired]
    assert loose is not None
    assert loose_import is not None
    assert loose < loose_import
    assert net is not None
    assert net_import is not None
    assert net > net_import
    assert net < loose
    steps = re.split(r"^\d+\. ", exercise, flags=re.MULTILINE)
    for day, amounts in (
        ("15 June 2023", (domestic, foreign, french, imported, french - imported)),
        ("4 June 2026", (loose, net, loose_import, net_import, loose - net)),
    ):
        step = next(step for step in steps if day in step)
        for value in amounts:
            assert f"€{value / 100:.2f}/kg" in step
    assert "0,25 €/kg" in exercise
    assert "Comparer les mêmes semaines" in exercise


def test_worked_examples_match_the_published_cohorts():
    method = Path("docs/methodology/waiting.md").read_text()
    edition = json.loads(storage.read(REFERENCE))
    for key, label, cap in (("mini", "mini-SWE-agent", 25), ("openHands", "OpenHands", 40)):
        lanes = edition["rewind"][key]
        current = {i for i, (_, *flips) in enumerate(lanes) if sum(k <= cap for k in flips) % 2}
        final = {i for i, (_, *flips) in enumerate(lanes) if len(flips) % 2}
        steps = sum(lane[0] for lane in lanes)
        saved = sum(max(lane[0] - cap, 0) for lane in lanes)
        assert (
            f"| {label} at {cap} | {len(current)} | {len(final - current)} "
            f"| {len(current - final)} | {len(final)} | {saved / steps:.1%} of {steps:,} |"
        ) in method
    race = edition["race"]
    assert (
        f"| Random single attempt | {race['passes']:,} | {race['groups'] * 5:,} attempts |"
        in method
    )
    for label, count in (
        ("First return", race["byDelay"][0]),
        ("Any pass within two more minutes", race["byDelay"][2]),
        ("Any pass within five more minutes", race["byDelay"][5]),
        ("Any pass by the end", race["ever"]),
    ):
        assert f"| {label} | {count:,} | {race['groups']:,} groups |" in method
    grid_counts = edition["grid"][10][9][:4]
    assert json.dumps(grid_counts, separators=(",", ":")) in method
    assert f"{sum(grid_counts) // 4:,} runs" in method


def test_active_projects_have_documentation():
    readme = Path("README.md").read_text()
    publications = readme.split("## Publications", 1)[1].split("\n## ", 1)[0]
    root = "https://eberkut.github.io/dataviz/"
    assert f"({root})" in readme
    for project in json.loads(Path("web/src/lib/projects.json").read_text()):
        if project["active"]:
            assert f"({root}{project['slug']})" in publications
            assert f"docs/methodology/{project['id']}.md" in publications
            assert f"data/{project['id']}/README.md" in publications
            assert Path(f"data/{project['id']}/README.md").is_file()
            assert Path(f"web/src/pages/{project['slug'].rstrip('/')}.astro").is_file()
            assert Path(f"schemas/{project['id']}.json").is_file()
