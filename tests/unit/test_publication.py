"""Publication rules that can be checked without a site build."""

import json
from pathlib import Path

import pytest
from bs4 import BeautifulSoup

from dataviz import catalog
from dataviz import publication as site


@pytest.mark.parametrize(
    ("field", "value", "reason"),
    [
        ("slug", "about/", "Inconsistent"),
        ("slug", "../outside/", "Unsafe"),
        ("experiments", ["run/", "run/"], "Unsafe"),
        ("experiments", ["../"], "Unsafe"),
        ("experiments", ["a//"], "Unsafe"),
        ("experiments", ["%2F/"], "Unsafe"),
        ("experiments", ["x"], "Unsafe"),
    ],
)
def test_invalid_registry(tmp_path, monkeypatch, field, value, reason):
    path = Path("web/src/lib/projects.json")
    registry = json.loads(path.read_text())
    registry[0][field] = value
    monkeypatch.chdir(tmp_path)
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(registry))
    with pytest.raises(ValueError, match=reason):
        site.projects()


@pytest.mark.parametrize("filename", ["../outside", "/absolute", "index.html", "_astro/extra.js"])
def test_dataset_cannot_replace_site_assets_or_escape_inventory(filename):
    sample = catalog.Dataset("v1", b"{}", files={filename: b""})
    with pytest.raises(ValueError, match="Missing or conflicting"):
        site._check_files({"sample": sample}, {"index.html", "_astro/extra.js"}, {"index.html"})


@pytest.mark.parametrize(
    ("original", "changed", "reason"),
    [
        ("</head>", "<script>alert(1)</script></head>", "HTML"),
        ("<body>", '<body onLoad="alert(1)">', "HTML"),
        ("<body>", '<body onclick="alert(1)">', "HTML"),
        ('name="build-revision"', 'name="old-revision"', "HTML"),
        ('lang="fr"', 'lang="en"', "HTML"),
        ('property="og:image"', 'property="invalid"', "metadata"),
    ],
)
def test_invalid_page_metadata(original, changed, reason):
    html = f"""<html lang="fr"><head>
      <meta name="build-revision" content="current">
      <link rel="canonical" href="{site.ROOT}">
      <meta property="og:image" content="{site.ROOT}previews/collection.png">
      <meta property="og:image:alt" content="Preview">
      <meta property="og:image:width" content="1200">
      <meta property="og:image:height" content="630">
      </head><body></body></html>"""
    page = BeautifulSoup(html.replace(original, changed), "html.parser")
    with pytest.raises(ValueError, match=reason):
        site._metadata(page, "", None, "current", embed=False)


@pytest.mark.parametrize(
    ("link", "reason"),
    [
        ('<a href="#absent">', "anchor"),
        ('<svg><use href="#absent"/></svg>', "anchor"),
        ('<a href="/outside/">', "prefix"),
        ('<a href="https://eberkut.github.io/outside/">', "prefix"),
        ('<a href="/dataviz/unknown/">', "Unknown link"),
        ('<script src="/dataviz/_astro/../entry.js"></script>', "asset URL"),
    ],
)
def test_invalid_link(link, reason):
    with pytest.raises(ValueError, match=reason):
        site._assets("", {"": BeautifulSoup(link, "html.parser")}, {""})


def test_cyclic_imports():
    a, b = "_astro/a.js", "_astro/b.js"
    assert site._modules({a}, {a: ["./b.js"], b: ["/dataviz/_astro/a.js"]}) == {a, b}


@pytest.mark.parametrize(
    ("limit", "route"), [("JS_LIMIT", "story/"), ("HOME_LIMIT", ""), ("PAGE_LIMIT", "story/")]
)
def test_transfer_budgets(tmp_path, monkeypatch, limit, route):
    monkeypatch.setattr(site, "DIST", tmp_path)
    monkeypatch.setattr(site, limit, 1)
    page = tmp_path / site.filename(route)
    page.parent.mkdir(exist_ok=True)
    page.write_text("<html></html>")
    (tmp_path / "entry.js").write_text("export const n = 1")
    with pytest.raises(ValueError, match="transfer"):
        site._transfer(route, {"entry.js"})
