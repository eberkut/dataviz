"""Build each profile, copying the production tree only for destructive checks."""

import gzip
import json
import os
import shutil
import subprocess
from functools import cache
from pathlib import Path

import pytest
from bs4 import BeautifulSoup
from typer.testing import CliRunner

from dataviz import catalog, storage
from dataviz import publication as site
from dataviz.__main__ import app, prepare

REVISION = "a" * 40
MARKER = "UNSELECTED_SOURCE_91394"
REGISTRY = Path("web/src/lib/projects.json")


@pytest.fixture(scope="module", autouse=True)
def reuse_weather_inputs():
    # These tests mutate copies of the output. The selected weather inputs never change.
    with pytest.MonkeyPatch.context() as patch:
        patch.setitem(catalog.LOADERS, "weather", cache(catalog.LOADERS["weather"]))
        yield


def copy_inputs(root: Path):
    web = root / "web"
    for folder in ("web/src", "web/public", "data", "tests/fixtures"):
        shutil.copytree(folder, root / folder)
    for name in ("astro.config.mjs", "package.json", "tsconfig.json", "imports.mjs"):
        shutil.copyfile(Path("web") / name, web / name)
    (web / "node_modules").symlink_to(Path("web/node_modules").resolve(), target_is_directory=True)
    for name in ("note.md", "docs/unlisted.md", "data/deep/other.json", ".local/result.txt"):
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(MARKER)


def build(root: Path, profile: str):
    web = root / "web"
    npm = shutil.which("npm")
    assert npm
    with pytest.MonkeyPatch.context() as patch:
        patch.chdir(root)
        patch.setattr(storage, "revision", lambda: REVISION)
        if profile == "production":
            prepare("production", storage.INDEX)
        else:
            prepare("fixtures", None)
        subprocess.run(  # noqa: S603 - fixed npm script and arguments
            [npm, "run", "build"],
            check=True,
            cwd=web,
            env={**os.environ, "ASTRO_TELEMETRY_DISABLED": "1"},
            timeout=90,
        )


def test_reject_example(tmp_path, monkeypatch):
    copy_inputs(tmp_path)
    build(tmp_path, "fixtures")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(storage, "revision", lambda: REVISION)
    with pytest.raises(ValueError, match="production"):
        site.check()


@pytest.fixture(scope="module")
def production(tmp_path_factory):
    root = tmp_path_factory.mktemp("production")
    copy_inputs(root)
    build(root, "production")
    return root


@pytest.fixture
def published(production, monkeypatch):
    """Read-only access to the shared production build."""
    monkeypatch.chdir(production)
    monkeypatch.setattr(storage, "revision", lambda: REVISION)
    return site.DIST


@pytest.fixture
def dist(production, tmp_path, monkeypatch):
    for folder in ("web/dist", "web/public"):
        shutil.copytree(production / folder, tmp_path / folder)
    shutil.copytree(
        production / "data", tmp_path / "data", ignore=shutil.ignore_patterns("weather")
    )
    shutil.copyfile("web/imports.mjs", tmp_path / "web/imports.mjs")
    (tmp_path / "web/node_modules").symlink_to(Path("web/node_modules").resolve())
    (tmp_path / REGISTRY).parent.mkdir(parents=True)
    shutil.copyfile(production / REGISTRY, tmp_path / REGISTRY)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(storage, "revision", lambda: REVISION)
    return tmp_path / "web/dist"


def test_changed_supplement(dist):
    build = json.loads((dist / "build.json").read_text())
    digest = build["datasets"]["waiting"]["supplementSha256"]
    (dist / f"waiting-{digest}.json").write_bytes(b"{}")
    with pytest.raises(ValueError, match="Supplement differs"):
        site.check()


@pytest.mark.parametrize("change", ["year", "industry", "account", "full", "digest", "duplicate"])
def test_figaro_opening_mismatch(published, change):
    data = catalog.LOADERS["figaro"]("production")
    page = BeautifulSoup((published / "the-second-label/index.html").read_text(), "html.parser")
    snapshot = page.select_one("script#snapshot")
    assert snapshot
    full = json.loads(data.raw)
    opening = json.loads(snapshot.get_text())
    industries = opening["accounts"]["2024"]
    match change:
        case "year":
            industries["C29"] = full["accounts"]["2023"]["C29"]
        case "industry":
            industries["C29"] = full["accounts"]["2024"]["C26"]
        case "account":
            industries["C29"]["AT"]["direct"] += 0.000001
        case "full":
            opening = full
        case "digest":
            build = json.loads((published / "build.json").read_bytes())
            snapshot["data-sha256"] = build["datasets"]["ports"]["sha256"]
        case "duplicate":
            snapshot.insert_after(BeautifulSoup(str(snapshot), "html.parser"))
    snapshot.string = json.dumps(opening)
    page = BeautifulSoup(str(page), "html.parser")
    with pytest.raises(ValueError, match="Embedded edition mismatch"):
        site._check_dataset(page, "figaro", data)


@pytest.mark.parametrize(
    ("change", "reason"), [("corrupt", "Download differs"), ("missing", "missing input figaro-")]
)
def test_figaro_download_mismatch(dist, change, reason):
    download = next(dist.glob("figaro-*.json"))
    if change == "missing":
        download.unlink()
    else:
        download.write_bytes(download.read_bytes() + b"\n")
    with pytest.raises(ValueError, match=reason):
        site.check()


@pytest.mark.parametrize("filename", ["directory.json", "places.json", "regions-100m.geojson.gz"])
def test_changed_weather_index(dist, filename):
    file = dist / filename
    assert file.is_file()
    file.write_bytes(b"{}")
    with pytest.raises(ValueError, match="Dataset asset differs"):
        site.check()


def test_missing_station(dist):
    next((dist / "stations").glob("*.bin")).unlink()
    with pytest.raises(ValueError, match="Missing or conflicting dataset asset"):
        site.check()


@pytest.mark.parametrize(
    "field", ["data-sha256", "data-opening", "data-expanded", "data-retrieved"]
)
def test_weather_embedded_reference(published, field):
    html = (published / "dehors-quand-meme/index.html").read_text()
    page = BeautifulSoup(html.replace(field, "data-removed", 1), "html.parser")
    with pytest.raises(ValueError, match=r"Weather edition|Opening station"):
        site._opening_grid(page, catalog.LOADERS["weather"]("production"))


def test_unlisted_opening_grid():
    weather = catalog.LOADERS["weather"]("production")
    directory = json.loads(weather.files["directory.json"])
    station = directory["sites"][0]
    page = BeautifulSoup('<div id="weather-root"></div>', "html.parser")
    root = page.select_one("#weather-root")
    assert root
    root["data-sha256"] = weather.sha256
    root["data-opening"] = json.dumps(station)
    root["data-expanded"] = "true"
    root["data-retrieved"] = json.loads(weather.raw)["retrieved"]
    missing = catalog.Dataset(
        weather.edition, weather.raw, files={"directory.json": weather.files["directory.json"]}
    )
    with pytest.raises(ValueError, match="Missing opening grid"):
        site._opening_grid(page, missing)


def test_opening_grid_budget(published, monkeypatch):
    weather = catalog.LOADERS["weather"]("production")
    route = "dehors-quand-meme/"
    path = site.filename(route)
    root = BeautifulSoup((published / path).read_bytes(), "html.parser")
    grid = site._opening_grid(root, weather)
    transfer = site._transfer
    observed = {}

    def measure(name, assets):
        observed[name] = assets
        return transfer(name, assets)

    monkeypatch.setattr(site, "_transfer", measure)
    report = site.check()
    assert observed[route] & weather.files.keys() == {grid}
    without = transfer(route, observed[route] - {grid})
    assert report["routes"][path]["gzip"] == without["gzip"] + len(weather.files[grid])


def test_publication_boundary(published):
    result = CliRunner().invoke(app, ["check-site", "--require-commit"])
    assert result.exit_code == 0, result.exception
    report = json.loads(result.stdout)
    assert report["revision"] == REVISION
    assert report["profile"] == "production"
    assert all(
        MARKER.encode() not in (published / f).read_bytes() for f in site.inventory(published)
    )


@pytest.mark.usefixtures("published")
@pytest.mark.parametrize(("revision", "reason"), [(None, "commit"), ("b" * 40, "production")])
def test_reject_wrong_revision(monkeypatch, revision, reason):
    monkeypatch.setattr(storage, "revision", lambda: revision)
    with pytest.raises(ValueError, match=reason):
        site.check(require_commit=True)


@pytest.mark.parametrize(
    "file", ["unexpected.txt", "_astro/injected.abcd.js", "about/index.html.map"]
)
def test_unlisted_file(dist, file):
    (dist / file).write_text("unexpected")
    with pytest.raises(ValueError, match="inventory"):
        site.check()


@pytest.mark.parametrize(
    ("route", "original", "changed", "reason"),
    [
        ("the-second-label", '{"edition":', '{"extra":1,"edition":', "Embedded"),
        ("a-prix-mur", '{"edition":', '{"extra":1,"edition":', "Embedded"),
        ("a-prix-mur", " download", " data-removed", "Missing edition download"),
    ],
)
def test_corrupt_html(dist, route, original, changed, reason):
    page = dist / route / "index.html"
    page.write_text(page.read_text().replace(original, changed, 1))
    with pytest.raises(ValueError, match=reason):
        site.check()


def test_symlink(dist):
    (dist / "link").symlink_to(dist / "index.html")
    with pytest.raises(ValueError, match="filesystem"):
        site.check()


def test_sitemap(dist):
    (dist / "sitemap.xml").write_text("<urlset/>")
    with pytest.raises(ValueError, match="sitemap"):
        site.check()


@pytest.mark.usefixtures("dist")
def test_public_assets():
    Path("web/public/extra").touch()
    with pytest.raises(ValueError, match="assets"):
        site.check()


@pytest.mark.usefixtures("published")
def test_enforce_disk_budget(monkeypatch):
    monkeypatch.setattr(site, "DISK_LIMIT", 1)
    with pytest.raises(ValueError, match="disk"):
        site.check()


def add_example(key, registry, selection, monkeypatch):
    registry.append(
        {
            **registry[0],
            "id": key,
            "title": key.title(),
            "slug": f"{key}/",
            "experiments": ["experiment/"],
            "preview": f"previews/{key}.png",
            "previewAlt": "Example chart",
            "fixtureNotice": "sample observations",
            "lang": "en",
            "language": "English",
        }
    )
    shutil.copyfile(site.PUBLIC / registry[0]["preview"], site.PUBLIC / registry[-1]["preview"])
    selection["active"][key] = {"edition": "v1"}
    sample = catalog.Dataset("v1", b'{"value":"</script>"}\n')
    monkeypatch.setitem(catalog.LOADERS, key, lambda _: sample)
    project = Path("web/src/projects") / key
    project.mkdir()
    (project / "Teaser.astro").write_text(
        """---
import ProjectLinks from "../../components/ProjectLinks.astro";
const {project} = Astro.props;
---
<article lang={project.lang}><ProjectLinks project={project} /></article>"""
    )
    pages = Path("web/src/pages")
    (pages / f"{key}.astro").write_text(
        """---
import Page from "../layouts/Page.astro";
import { projectById, href } from "../lib/registry";
const project = projectById("sample");
---
<Page path={project.slug} title={project.title} description="Test">
  <h1>{project.title}</h1>
  <a href={href(project.slug + "experiment/")}>Experiment</a>
  <h2 id="sources">Sources</h2>
</Page>""".replace("sample", key)
    )
    (pages / key).mkdir()
    (pages / key / "experiment.astro").write_text(
        """---
import Page from "../../layouts/Page.astro";
import Snapshot from "../../components/Snapshot.astro";
import { projectById, datasetStem, href } from "../../lib/registry";
import build from "../../../.prepared/build.json";
import data from "../../../.prepared/sample.json";
const { sha256 } = build.datasets.sample;
const project = projectById("sample");
---
<Page path={project.slug + "experiment/"} title="Experiment" description="Test">
  <h1>Experiment</h1>
  <a download href={href(datasetStem(project, sha256) + ".json")}>Data</a>
  <Snapshot data={data} sha256={sha256} />
  <button>Choose</button>
  <script>
    import { createNavigation } from "../../lib/navigation";
    document.querySelector("button").onclick = () => createNavigation(history).push("?choice");
  </script>
</Page>""".replace("sample", key)
    )
    return sample


def test_add_publication(tmp_path, monkeypatch):
    """Build project indexes and experiments without duplicating data on the indexes."""
    copy_inputs(tmp_path)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(storage, "revision", lambda: REVISION)
    registry = json.loads(REGISTRY.read_text())
    selection = storage.selection()
    sample = add_example("sample", registry, selection, monkeypatch)
    REGISTRY.write_bytes(storage.pretty(registry))
    storage.INDEX.write_bytes(storage.pretty(selection))
    dist = site.DIST
    build(tmp_path, "fixtures")
    assert "Demo · sample observations" in (dist / "sample/index.html").read_text()
    build(tmp_path, "production")
    name = f"sample-{sample.sha256}.json"
    report = site.check()
    assert report["datasets"]["sample"]["sha256"] == sample.sha256
    home = BeautifulSoup((dist / "index.html").read_text(), "html.parser")
    assert [a.get("href") for a in home.select("main article a")] == [
        "/dataviz/" + item["slug"] + fragment for item in registry for fragment in ("", "#sources")
    ]
    assert not home.select('footer a[href$="#sources"]')
    assert [tag.get("lang") for tag in home.select("main article")] == [
        item["lang"] for item in registry
    ]
    assert not home.select('a[href="/dataviz/"]')
    index = (dist / "sample/index.html").read_text()
    assert 'id="snapshot"' not in index
    assert 'href="/dataviz/sample/experiment/"' in index
    page = BeautifulSoup((dist / "sample/experiment/index.html").read_text(), "html.parser")
    assert page.select_one('html[lang="en"][data-project="sample"]')
    assert page.select_one('nav[aria-label="Main navigation"] a[href="/dataviz/about/#en"]')
    skip = page.select_one("a")
    assert skip
    assert skip.get_text(strip=True) == "Skip to content"
    sources = page.select_one('footer a[href="/dataviz/sample/#sources"]')
    assert sources
    assert sources.get_text(strip=True) == "Sources and methods"
    assert len(page.select('a[href="/dataviz/"]')) == 1
    assert report["routes"]["sample/index.html"]["javascript"] == 0
    (dist / name).write_bytes(b"{}")
    with pytest.raises(ValueError, match="Download differs"):
        site.check()


def test_shared_modules_counted_once_per_route(dist):
    # Two branches reach the same chunk. Both pages must count it once.
    assets = dist / "_astro"
    shared = assets / "shared.js"
    shared.write_text("export const n = 1")
    left = assets / "left.js"
    left.write_text('export { n } from "./shared.js"')
    right = assets / "right.js"
    right.write_text('import "/dataviz/_astro/shared.js"')
    entry = assets / "entry.js"
    entry.write_text('import "./left.js"; import "./right.js"')
    for route, script in [("about/index.html", entry), ("index.html", shared)]:
        path = dist / route
        tag = f'<script type="module" src="/dataviz/_astro/{script.name}"></script>'
        path.write_text(path.read_text().replace("</head>", tag + "</head>"))
    report = site.check()["routes"]
    size = len(gzip.compress(shared.read_bytes()))
    assert report["index.html"]["javascript"] == size
    assert report["about/index.html"]["javascript"] == size + sum(
        len(gzip.compress(file.read_bytes())) for file in (entry, left, right)
    )
    left.unlink()
    with pytest.raises(ValueError, match="Missing JavaScript"):
        site.check()


@pytest.mark.parametrize(
    ("code", "reason"),
    [
        ("import('https://example.org/a.js')", "Unsupported JavaScript"),
        ("import('./' + name)", "Unsupported JavaScript"),
        ("import(`./${name}.js`)", "Unsupported JavaScript"),
        ('import "../outside.js"', "Unsupported JavaScript"),
        ('import "broken', "Cannot parse"),
    ],
)
def test_invalid_module(tmp_path, monkeypatch, code, reason):
    monkeypatch.setattr(site, "DIST", tmp_path)
    entry = "_astro/entry.js"
    (tmp_path / "_astro").mkdir()
    (tmp_path / entry).write_text(code)
    with pytest.raises(ValueError, match=reason):
        site._modules({entry}, site._imports({entry}))


def test_reject_stale_sensitivity(dist):
    path = Path("data/waiting/sensitivity.json")
    supplement = json.loads(path.read_bytes())
    supplement["blindSixtieths"][1] -= 1
    path.write_bytes(storage.pretty(supplement))
    index = storage.selection()
    index["active"]["waiting"]["sensitivitySha256"] = storage.digest(path.read_bytes())
    storage.INDEX.write_bytes(storage.pretty(index))
    with pytest.raises(ValueError, match="Build does not match"):
        site.check()
    build, _ = catalog.resolve("production")
    (dist / "build.json").write_bytes(storage.pretty(build))
    with pytest.raises(ValueError, match="Embedded edition"):
        site.check()
