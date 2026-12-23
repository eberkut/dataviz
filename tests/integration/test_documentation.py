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

from dataviz.__main__ import app
from dataviz.pipelines.prices.snapshot import parse
from dataviz.pipelines.prices.source import counts

ROOT = Path.cwd()
DOCUMENTS = [
    Path("README.md"),
    Path("CONTRIBUTING.md"),
    Path("AGENTS.md"),
    *sorted(Path("docs").rglob("*.md")),
    *sorted(Path("data").glob("*/README.md")),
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


def test_readme_exercise():
    readme = Path("README.md").read_text()
    fixture = parse(Path("tests/fixtures/prices.json").read_bytes(), fixtures=True)
    packs = [list(map(list, s.values)) for s in fixture.series[:2]]
    expected = []
    for premium in (0, 25):
        for i in (0, 1):
            numerator, total = counts(packs[i], premium, packs[1 - i])
            expected.append(f"{numerator}/{total}")
    exercise = readme.split("## Try the June comparison", 1)[1].split("\n## ", 1)[0]
    assert re.findall(r"\b\d+/\d+\b", exercise) == expected
    week = fixture.weeks.index(date(2023, 6, 15))
    french, imported = packs[1][week]
    assert french is not None
    assert imported is not None
    assert "15 June 2023" in exercise
    assert "4 June 2026" in exercise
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
    assert re.findall(r"€(\d+\.\d{2})/kg", exercise) == [
        f"{cents / 100:.2f}" for cents in (french, imported, french - imported, loose - net)
    ]
    assert "0,25 €/kg" in readme
    assert "Comparer les mêmes semaines" in readme
    assert "docs/methodology/prices.md" in readme


def test_active_projects_have_documentation():
    readme = Path("README.md").read_text()
    intro = readme.split("## Try the June comparison", 1)[0]
    root = "https://eberkut.github.io/dataviz/"
    assert f"({root})" in intro
    for project in json.loads(Path("web/src/lib/projects.json").read_text()):
        if project["active"]:
            assert f"({root}{project['slug']})" in intro
            assert f"docs/methodology/{project['id']}.md" in readme
            assert Path(f"data/{project['id']}/README.md").is_file()
            assert Path(f"web/src/pages/{project['slug'].rstrip('/')}.astro").is_file()
            assert Path(f"schemas/{project['id']}.json").is_file()
