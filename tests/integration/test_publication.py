"""Build once per profile, then corrupt independent copies of the output."""

import gzip
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest
from typer.testing import CliRunner

from dataviz import catalog, storage
from dataviz import publication as site
from dataviz.__main__ import app, prepare

REVISION = "a" * 40
MARKER = "UNSELECTED_SOURCE_91394"
REGISTRY = Path("web/src/lib/projects.json")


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
def dist(production, tmp_path, monkeypatch):
    for folder in ("web/dist", "web/public", "data"):
        shutil.copytree(production / folder, tmp_path / folder)
    shutil.copyfile("web/imports.mjs", tmp_path / "web/imports.mjs")
    (tmp_path / "web/node_modules").symlink_to(Path("web/node_modules").resolve())
    (tmp_path / REGISTRY).parent.mkdir(parents=True)
    shutil.copyfile(production / REGISTRY, tmp_path / REGISTRY)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(storage, "revision", lambda: REVISION)
    return tmp_path / "web/dist"


def test_publication_boundary(dist):
    result = CliRunner().invoke(app, ["check-site", "--require-commit"])
    assert result.exit_code == 0, result.exception
    report = json.loads(result.stdout)
    assert report["revision"] == REVISION
    assert report["profile"] == "production"
    assert all(MARKER.encode() not in (dist / f).read_bytes() for f in site.inventory(dist))


@pytest.mark.usefixtures("dist")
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
    ("original", "changed", "reason"),
    [
        ('{"edition":', '{"extra":1,"edition":', "Embedded"),
        ("#sources", "#absent", "anchor"),
        ("</head>", "<script>alert(1)</script></head>", "HTML"),
        ('id="wheel"', 'id="wheel" onLoad="alert(1)"', "HTML"),
        ('id="more"', 'id="more" onclick="alert(1)"', "HTML"),
        (" download", " data-removed", "Embedded"),
        ('name="build-revision"', 'name="old-revision"', "HTML"),
        ('lang="fr"', 'lang="en"', "HTML"),
        ('property="og:image"', 'property="invalid"', "metadata"),
        ('href="/dataviz/about/"', 'href="/outside/"', "prefix"),
        ('href="/dataviz/about/"', 'href="https://eberkut.github.io/outside/"', "prefix"),
        ('href="/dataviz/about/"', 'href="/dataviz/unknown/"', "Unknown link"),
        ('src="/dataviz/_astro/', 'src="/dataviz/_astro/../', "asset URL"),
    ],
)
def test_corrupt_html(dist, original, changed, reason):
    page = dist / "a-prix-mur/index.html"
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


@pytest.mark.usefixtures("dist")
@pytest.mark.parametrize(
    ("slug", "reason"), [("about/", "Inconsistent"), ("../outside/", "Unsafe")]
)
def test_invalid_route(slug, reason):
    registry = json.loads(REGISTRY.read_text())
    registry[0]["slug"] = slug
    REGISTRY.write_text(json.dumps(registry))
    with pytest.raises(ValueError, match=reason):
        site.check()


@pytest.mark.usefixtures("dist")
@pytest.mark.parametrize(
    ("limit", "reason"),
    [
        ("JS_LIMIT", "transfer"),
        ("HOME_LIMIT", "transfer"),
        ("PAGE_LIMIT", "transfer"),
        ("DISK_LIMIT", "disk"),
    ],
)
def test_enforce_budgets(monkeypatch, limit, reason):
    monkeypatch.setattr(site, limit, 1)
    with pytest.raises(ValueError, match=reason):
        site.check()


def test_two_editions(tmp_path, monkeypatch):
    """Build two independent routes with shared browser code and separate downloads."""
    copy_inputs(tmp_path)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(storage, "revision", lambda: REVISION)
    registry = json.loads(REGISTRY.read_text())
    registry.append({**registry[0], "id": "sample", "slug": "sample/", "lang": "en"})
    REGISTRY.write_bytes(storage.pretty(registry))
    selection = storage.selection()
    selection["active"]["sample"] = {"edition": "v1"}
    storage.INDEX.write_bytes(storage.pretty(selection))
    sample = catalog.Dataset("v1", b'{"value":"</script>"}\n')
    monkeypatch.setitem(catalog.LOADERS, "sample", lambda _: sample)
    project = Path("web/src/projects/sample")
    project.mkdir()
    (project / "Teaser.astro").write_text(
        """---
import { href } from "../../lib/registry";
---
<a href={href(Astro.props.project.slug)}>Sample</a>"""
    )
    Path("web/src/pages/sample.astro").write_text(
        """---
import Page from "../layouts/Page.astro";
import Snapshot from "../components/Snapshot.astro";
import { projectById, datasetStem, href } from "../lib/registry";
import build from "../../.prepared/build.json";
import data from "../../.prepared/sample.json";
const { sha256 } = build.datasets.sample;
const project = projectById("sample");
---
<Page path={project.slug} lang={project.lang} title="Sample" description="Test">
  <a id="sources" download href={href(datasetStem(project, sha256) + ".json")}>Data</a>
  <Snapshot data={data} sha256={sha256} />
  <script>
    import { createNavigation } from "../lib/navigation";
    document.onclick = () => createNavigation(history).push("?sample");
  </script>
</Page>"""
    )
    build(tmp_path, "production")
    dist = site.DIST
    name = f"sample-{sample.sha256}.json"
    assert 'href="/dataviz/sample/"' in (dist / "index.html").read_text()
    report = site.check()
    assert report["datasets"]["sample"]["sha256"] == sample.sha256
    shared = next((dist / "_astro").glob("navigation.*.js"))
    for route in ("sample", "a-prix-mur"):
        entry = next((dist / "_astro").glob(f"{route}.astro*.js"))
        assert report["routes"][route + "/index.html"]["javascript"] == sum(
            len(gzip.compress(file.read_bytes())) for file in (entry, shared)
        )
    shared.rename(shared.with_suffix(".missing"))
    with pytest.raises(ValueError, match="Missing JavaScript"):
        site.check()
    shared.with_suffix(".missing").rename(shared)
    (dist / name).write_bytes(b"{}")
    with pytest.raises(ValueError, match="Download differs"):
        site.check()


@pytest.mark.parametrize(
    ("code", "reason"),
    [
        ("import('https://example.org/a.js')", "Unsupported JavaScript"),
        ('import "../outside.js"', "Unsupported JavaScript"),
        ('import "broken', "Cannot parse"),
    ],
)
def test_invalid_module(dist, code, reason):
    next((dist / "_astro").glob("*.js")).write_text(code)
    with pytest.raises(ValueError, match=reason):
        site.check()


def test_cyclic_imports():
    a, b = "_astro/a.js", "_astro/b.js"
    assert site._modules({a}, {a: ["./b.js"], b: ["/dataviz/_astro/a.js"]}) == {a, b}
