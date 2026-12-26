"""Check the exact static tree that will be served at /dataviz/."""

import gzip
import json
import re
import subprocess
from pathlib import Path
from typing import TypedDict
from urllib.parse import urlsplit

from bs4 import BeautifulSoup
from pydantic import TypeAdapter

from . import catalog, storage

ROOT = "https://eberkut.github.io/dataviz/"


DIST = Path("web/dist")
PUBLIC = Path("web/public")
JS_LIMIT = 150_000
HOME_LIMIT = 300_000
PAGE_LIMIT = 500_000
DISK_LIMIT = 500_000_000


class Project(TypedDict):
    id: str
    slug: str
    image: str
    preview: str
    previewAlt: str
    experiments: list[str]
    lang: str
    active: bool


def projects() -> dict[str, Project]:
    entries: list[Project] = json.loads(storage.read(Path("web/src/lib/projects.json")))
    active: dict[str, Project] = {item["id"]: item for item in entries if item["active"]}
    slugs = {item["slug"] for item in active.values()}
    if (
        len(active) != len([item for item in entries if item["active"]])
        or len(slugs) != len(active)
        or slugs & {"about/"}
        or active.keys() != catalog.LOADERS.keys()
    ):
        raise ValueError("Inconsistent project registry")
    for item in active.values():
        children = item["experiments"]
        if (
            not re.fullmatch("[a-z0-9-]+/", item["slug"])
            or not re.fullmatch(r"[a-z0-9-]+\.svg", item["image"])
            or not re.fullmatch(r"previews/[a-z0-9-]+\.png", item["preview"])
            or not item["previewAlt"].strip()
            or item["lang"] not in {"fr", "en"}
            or len(set(children)) != len(children)
            or any(not re.fullmatch("(?:[a-z0-9-]+/)+", part) for part in children)
        ):
            raise ValueError("Unsafe registry path")
    return active


def inventory(root: Path) -> set[str]:
    files = set()
    for path in root.rglob("*"):
        if path.is_symlink() or not (path.is_dir() or path.is_file()):
            raise ValueError("Unexpected filesystem entry")
        if path.is_file():
            files.add(path.relative_to(root).as_posix())
    return files


def filename(route: str) -> str:
    return route + "index.html" if not route or route.endswith("/") else route


def asset(url: str) -> str:
    if not re.fullmatch(r"/dataviz/_astro/[A-Za-z0-9._-]+\.(?:woff2|css|js)", url):
        raise ValueError(f"Unexpected asset URL {url}")
    return url.removeprefix("/dataviz/")


def _edition(*, require_commit: bool) -> tuple[dict, dict[str, catalog.Dataset]]:
    build, datasets = catalog.resolve("production")
    if require_commit and build["revision"] == "local":
        raise ValueError("Publication requires a commit")
    if storage.read(DIST / "build.json") != storage.pretty(build):
        raise ValueError("Build does not match the selected production edition")
    return build, datasets


def _check_dataset(page: BeautifulSoup, key: str, data: catalog.Dataset) -> str:
    payload = f"{key}-{data.sha256}.json"
    if storage.read(DIST / payload) != data.raw:
        raise ValueError("Download differs from selected production edition")
    if not page.select_one(f'a[download][href="/dataviz/{payload}"]'):
        raise ValueError("Missing edition download")
    if key == "weather":
        return payload
    expected = json.loads(data.raw)
    if key == "figaro":
        # Only the opening accounts ship inline. The digest still covers the full download.
        expected["accounts"] = {"2024": {"C29": expected["accounts"]["2024"]["C29"]}}
    embedded = page.select('script#snapshot[type="application/json"]:not([src])')
    if (
        len(embedded) != 1
        or embedded[0].get("data-sha256") != data.sha256
        or embedded[0].get("data-supplement")
        != (data.supplement.decode() if data.supplement is not None else None)
        or storage.pretty(json.loads(embedded[0].get_text())) != storage.pretty(expected)
    ):
        raise ValueError("Embedded edition mismatch")
    return payload


def _check_files(datasets: dict[str, catalog.Dataset], files: set[str], expected: set[str]) -> None:
    # Inventory membership excludes absolute paths, traversal and symlinks before any read.
    for data in datasets.values():
        for path, raw in data.files.items():
            if path not in files or path in expected or path.startswith("_astro/"):
                raise ValueError("Missing or conflicting dataset asset")
            if storage.read(DIST / path) != raw:
                raise ValueError("Dataset asset differs from selected production edition")
            expected.add(path)


def _opening_grid(page: BeautifulSoup, data: catalog.Dataset) -> str:
    roots = page.select("#weather-root")
    if (
        len(roots) != 1
        or roots[0].get("data-sha256") != data.sha256
        or roots[0].get("data-expanded") != "true"
        or roots[0].has_attr("data-examples")
        or roots[0].get("data-retrieved") != json.loads(data.raw)["retrieved"]
    ):
        raise ValueError("Weather edition mismatch")
    expected = json.loads(data.files["directory.json"])["sites"][0]
    opening = json.loads(str(roots[0].get("data-opening", "null")))
    if not isinstance(opening, dict) or any(
        opening.get(field) != value
        for field, value in expected.items()
        if field not in {"days", "name", "sourceName"}
    ):
        raise ValueError("Opening station mismatch")
    grid = f"stations/{expected['file']}"
    if grid not in data.files:
        raise ValueError("Missing opening grid")
    return grid


def _metadata(
    page: BeautifulSoup, route: str, story: Project | None, revision: str, *, embed: bool
) -> None:
    image = (
        story["preview"]
        if story
        else ("previews/about.png" if route == "about/" else "previews/collection.png")
    )
    if (
        not page.find("html", lang=story["lang"] if story else "fr")
        or [tag.get("content") for tag in page.select('meta[name="build-revision"]')] != [revision]
        or page.select_one(".watermark")
        or len(page.select("script:not([src])")) != int(embed)
        or page.select("base,iframe,object,embed,[srcset]")
        or any(name.startswith("on") for tag in page.find_all() for name in tag.attrs)
    ):
        raise ValueError("Unsupported or nonproduction HTML")
    if (
        [link.get("href") for link in page.select('link[rel="canonical"]')] != [ROOT + route]
        or [tag.get("content") for tag in page.select('meta[property="og:image"]')]
        != [ROOT + image]
        or not page.find(
            "meta",
            property="og:image:alt",
            content=story["previewAlt"] if story else re.compile(r"\S"),
        )
        or not page.find("meta", property="og:image:width", content="1200")
        or not page.find("meta", property="og:image:height", content="630")
    ):
        raise ValueError("Incorrect page metadata")


def _assets(route: str, pages: dict[str, BeautifulSoup], targets: set[str]) -> set[str]:
    page = pages[route]
    assets = set()
    for tag in page.select("[href], [src]"):
        url = str(tag.get("href", tag.get("src", "")))
        if tag.name == "link" and tag.get("rel") == ["canonical"]:
            continue
        target = urlsplit(url)
        if (
            tag.name == "a"
            and target.scheme == "https"
            and target.hostname
            and target.hostname != urlsplit(ROOT).hostname
        ):
            continue
        if (
            target.netloc
            or target.scheme
            or (target.path and not target.path.startswith("/dataviz/"))
        ):
            raise ValueError(f"Link outside the site prefix {url}")
        dest = target.path.removeprefix("/dataviz/") if target.path else route
        if dest.startswith("_astro/"):
            assets.add(asset(url))
        elif dest not in targets:
            raise ValueError(f"Unknown link {url}")
        elif target.fragment and (dest not in pages or not pages[dest].find(id=target.fragment)):
            raise ValueError(f"Broken anchor {url}")
        elif tag.name == "use" and url.startswith("#") and target.fragment:
            # An inline SVG reference reuses geometry already counted in the HTML.
            continue
        elif tag.name != "a":
            assets.add(dest)
    return assets | _stylesheets(assets)


def _stylesheets(assets: set[str]) -> set[str]:
    dependencies = set()
    for css in [f for f in assets if f.endswith(".css")]:
        for url in re.findall(r'url\(["\']?([^)"\']+)', storage.read(DIST / css).decode()):
            if not url.startswith("#"):
                dependencies.add(asset(url))
    return dependencies


type ModuleGraph = dict[str, list[str | None]]


def _imports(files: set[str]) -> ModuleGraph:
    sources = {
        file: storage.read(DIST / file).decode()
        for file in files
        if file.startswith("_astro/") and file.endswith(".js")
    }
    result = subprocess.run(
        ["node", "web/imports.mjs"],  # noqa: S607 - use the checkout's Node version
        input=json.dumps(sources),
        text=True,
        capture_output=True,
        check=False,
        timeout=30,
    )
    if result.returncode:
        raise ValueError("Cannot parse built JavaScript")
    return TypeAdapter(ModuleGraph).validate_json(result.stdout)


def _modules(assets: set[str], imports: ModuleGraph) -> set[str]:
    pending = [path for path in assets if path.endswith(".js")]
    seen = set()
    while pending:
        path = pending.pop()
        if path in seen:
            continue
        seen.add(path)
        if path not in imports:
            raise ValueError("Missing JavaScript module")
        for specifier in imports[path]:
            if not specifier or not re.fullmatch(r"(?:\./|/dataviz/_astro/)[\w.-]+\.js", specifier):
                raise ValueError("Unsupported JavaScript import")
            pending.append(asset(specifier.replace("./", "/dataviz/_astro/", 1)))
    return seen


def _transfer(route: str, assets: set[str]) -> dict[str, int]:
    sizes_by_file = {}
    for f in assets | {filename(route)}:
        data = storage.read(DIST / f)
        sizes_by_file[f] = len(data if f.endswith((".woff2", ".bin")) else gzip.compress(data))
    size = sum(sizes_by_file.values())
    js = sum(v for k, v in sizes_by_file.items() if k.endswith(".js"))
    if js >= JS_LIMIT or size >= (PAGE_LIMIT if route else HOME_LIMIT):
        raise ValueError("Initial transfer budget exceeded")
    return {"gzip": size, "javascript": js}


def check(*, require_commit: bool = False) -> dict:
    registry = projects()
    stories = {
        project["slug"] + part: project
        for project in registry.values()
        for part in ["", *project["experiments"]]
    }
    editions = {
        project["slug"] + part: key
        for key, project in registry.items()
        for part in project["experiments"] or [""]
    }
    routes = {"", "about/", "404.html", *stories}
    static = {
        "icon.svg",
        "fonts.txt",
        "previews/about.png",
        "previews/collection.png",
        *(item["image"] for item in registry.values()),
        *(item["preview"] for item in registry.values()),
    }
    build, datasets = _edition(require_commit=require_commit)
    if inventory(PUBLIC) != static or any(
        storage.read(DIST / f) != storage.read(PUBLIC / f) for f in static
    ):
        raise ValueError("Unexpected or changed public assets")
    if sorted(
        re.findall(r"<loc>(.*?)</loc>", storage.read(DIST / "sitemap.xml").decode())
    ) != sorted(ROOT + p for p in routes - {"404.html"}):
        raise ValueError("Unexpected sitemap routes")
    pages = {
        p: BeautifulSoup(storage.read(DIST / filename(p)).decode(), "html.parser") for p in routes
    }
    downloads = {_check_dataset(pages[path], key, datasets[key]) for path, key in editions.items()}
    for key, data in datasets.items():
        if data.supplement is not None:
            payload = f"{key}-{storage.digest(data.supplement)}.json"
            if storage.read(DIST / payload) != data.supplement:
                raise ValueError("Supplement differs from selected production edition")
            downloads.add(payload)
    expected = static | downloads | {"build.json", "sitemap.xml"} | {filename(p) for p in routes}
    files = inventory(DIST)
    _check_files(datasets, files, expected)
    imports = _imports(files)
    sizes = {}
    targets = routes | static | downloads
    for route, page in pages.items():
        key = editions.get(route)
        _metadata(
            page, route, stories.get(route), build["revision"], embed=key not in {None, "weather"}
        )
        assets = _assets(route, pages, targets)
        if key == "weather":
            assets.add(_opening_grid(page, datasets[key]))
        assets.update(_modules(assets, imports))
        expected.update(assets)
        sizes[filename(route)] = _transfer(route, assets)
    if files != expected:
        raise ValueError("Unexpected output inventory")
    total = sum((DIST / f).stat().st_size for f in expected)
    if total >= DISK_LIMIT:
        raise ValueError("Site exceeds disk budget")
    return dict(build, bytes=total, routes=sizes)
