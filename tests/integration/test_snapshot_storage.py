import json
import shutil
from pathlib import Path

import httpx2
import pytest
from typer.testing import CliRunner

from dataviz import catalog, storage
from dataviz.__main__ import app
from dataviz.pipelines.prices import snapshot as db

CANDIDATE = Path(".local/candidate/prices")
runner = CliRunner()


@pytest.fixture
def checkout(tmp_path, monkeypatch):
    shutil.copytree(db.ACTIVE, tmp_path / db.ACTIVE)
    shutil.copyfile(storage.INDEX, tmp_path / storage.INDEX)
    monkeypatch.chdir(tmp_path)
    CANDIDATE.mkdir(parents=True)
    raw = storage.read(db.ACTIVE / db.PAYLOAD)
    (CANDIDATE / db.PAYLOAD).write_bytes(raw)
    (CANDIDATE / db.MANIFEST).write_bytes(db.describe(raw))
    return CANDIDATE


@pytest.fixture
def full_checkout(checkout, pytestconfig):
    shutil.copytree(pytestconfig.rootpath / "data", "data", dirs_exist_ok=True)
    shutil.copytree(pytestconfig.rootpath / "tests/fixtures", "tests/fixtures")
    return checkout


def test_schema():
    assert Path("schemas/prices.json").read_bytes() == storage.pretty(
        db.Snapshot.model_json_schema()
    )


@pytest.mark.usefixtures("full_checkout")
def test_prepare():
    for profile in ("fixtures", "production"):
        cmd = ["prepare", "--profile", profile]
        if profile == "production":
            assert runner.invoke(app, cmd).exit_code != 0
            cmd += ["--manifest", str(storage.INDEX)]
        result = runner.invoke(app, cmd)
        assert result.exit_code == 0, result.exception
        index = json.loads(storage.read(storage.PREPARED / "build.json"))
        assert index["profile"] == profile
        assert index["datasets"]["prices"]["sha256"] == storage.digest(
            storage.read(storage.PREPARED / db.PAYLOAD)
        )
    assert (
        runner.invoke(app, ["prepare", "--profile", "fixtures", "--manifest", "test"]).exit_code
        != 0
    )


def test_noop_and_outage(checkout, monkeypatch):
    before = db.load()

    def export(output):
        (output / db.PAYLOAD).write_bytes(before[1])

    monkeypatch.setattr(db.prices, "refresh", export)
    result = runner.invoke(app, ["refresh", "prices", "--output", str(checkout)])
    assert result.exit_code == 0, result.exception
    report = json.loads(result.output)
    assert not report["changed"]
    assert report == json.loads(
        runner.invoke(app, ["validate", "--candidate", str(checkout)]).output
    )
    approved = [
        "promote",
        "--candidate",
        str(checkout),
        "--previous",
        report["previous"],
        "--digest",
        report["candidate"],
    ]
    assert "No change" in runner.invoke(app, approved).output

    def offline(_output):
        raise TimeoutError

    monkeypatch.setattr(db.prices, "refresh", offline)
    with pytest.raises(TimeoutError):
        db.refresh(checkout)
    assert db.validate(checkout) == report
    assert db.load() == before


def test_malformed_export_preserves_candidate_and_offline_build(
    full_checkout, monkeypatch, export_form
):
    before = db.load(full_checkout)

    def respond(request):
        if request.method == "GET":
            market = request.url.query.decode()[1:5]
            return httpx2.Response(200, content=export_form(market))
        return httpx2.Response(200, content=b"<html>Temporarily unavailable</html>")

    client = httpx2.Client(transport=httpx2.MockTransport(respond))
    monkeypatch.setattr(db.prices.httpx2, "Client", lambda **_kwargs: client)
    with pytest.raises(ValueError, match="SYLK response"):
        db.refresh(full_checkout)
    assert db.load(full_checkout) == before
    result = runner.invoke(
        app, ["prepare", "--profile", "production", "--manifest", str(storage.INDEX)]
    )
    assert result.exit_code == 0, result.exception
    assert storage.read(storage.PREPARED / db.PAYLOAD) == before[1]


@pytest.mark.parametrize("target", [storage.INDEX, db.ACTIVE / db.PAYLOAD, db.ACTIVE / db.MANIFEST])
@pytest.mark.usefixtures("checkout")
def test_corrupt_selection(target):
    target.write_bytes(b"{}")
    with pytest.raises((KeyError, ValueError)):
        db.load()


@pytest.mark.parametrize(
    ("key", "prefix"),
    [
        ('"active":', '"active": {"other": {}},'),
        ('"prices":', '"prices": {},'),
        ('"sha256":', '"sha256": "wrong",'),
    ],
)
def test_ambiguous_index_blocks_promotion(checkout, key, prefix):
    before = db.load()
    report = db.validate(checkout)
    index = storage.INDEX.read_text().replace(key, prefix + key, 1)
    storage.INDEX.write_text(index)
    with pytest.raises(ValueError, match="Duplicate key"):
        db.validate(checkout)
    with pytest.raises(ValueError, match="Duplicate key"):
        db.promote(checkout, report["previous"], report["candidate"])
    assert storage.INDEX.read_text() == index
    assert (db.ACTIVE / db.PAYLOAD).read_bytes() == before[1]
    assert (db.ACTIVE / db.MANIFEST).read_bytes() == before[2]


@pytest.mark.parametrize("version", [True, 1.0, "1", 2])
def test_strict_index_version(version):
    with pytest.raises(ValueError, match="Invalid snapshot index"):
        storage.selection(storage.pretty({"schemaVersion": version, "active": {}}))


def test_paths(checkout):
    for path in (db.ACTIVE, Path(".local/candidate"), checkout / "../../../data"):
        with pytest.raises(ValueError, match="candidate"):
            db.validate(path)
    (checkout / "README.md").touch()
    with pytest.raises(ValueError, match="inventory"):
        db.validate(checkout)
    link = checkout.with_name("link")
    link.symlink_to(db.ACTIVE.resolve())
    with pytest.raises(ValueError, match="candidate"):
        db.refresh(link)


@pytest.mark.parametrize("interrupt_after", [1, 2, 3])
def test_promotion_and_rollback(checkout, monkeypatch, interrupt_after):
    before = db.load()
    s = json.loads(before[1])
    s["series"][0]["values"][1] = [202, 202]
    raw = db.prices.encode(s)
    (checkout / db.PAYLOAD).write_bytes(raw)
    (checkout / db.MANIFEST).write_bytes(db.describe(raw))
    result = db.validate(checkout)
    assert result["changed"]
    assert result["series"]["courgette-vrac"]["revised"] == 1
    args = checkout, result["previous"], result["candidate"]
    selection = storage.selection()
    selection["active"]["example"] = {"edition": "unchanged"}
    storage.replace(storage.INDEX, storage.pretty(selection))
    with pytest.raises(ValueError, match="review"):
        db.promote(checkout, "wrong", result["candidate"])
    original = storage.replace
    calls = []

    def interrupt(path, content):
        calls.append(path)
        original(path, content)
        if len(calls) == interrupt_after:
            raise OSError("interruption")

    monkeypatch.setattr(storage, "replace", interrupt)
    with pytest.raises(OSError, match="interruption"):
        db.promote(*args)
    assert db.load() == before
    assert storage.selection() == selection
    assert db.promote(*args)
    assert db.load()[1] == raw
    assert storage.selection()["active"]["example"] == {"edition": "unchanged"}
    with pytest.raises(ValueError, match="review"):
        db.promote(*args)


def test_future_candidate(checkout):
    active, raw, _ = db.load()
    payload = json.loads(raw)
    today = db.datetime.now(db.UTC).date()
    payload["retrieved"] = today.isoformat()
    db.parse(db.prices.encode(payload))
    tomorrow = today + db.timedelta(days=1)
    payload["retrieved"] = tomorrow.isoformat()
    raw = db.prices.encode(payload)
    active.retrieved = tomorrow
    (checkout / db.PAYLOAD).write_bytes(raw)
    (checkout / db.MANIFEST).write_bytes(
        db.metadata(active, raw, storage.Pipeline(commit=None, sha256="a" * 64))
    )
    with pytest.raises(ValueError, match="Future retrieval"):
        db.validate(checkout)


def test_manifest_and_file_checks(checkout):
    _, _, manifest = db.load(checkout)
    bad = json.loads(manifest)
    bad["pipeline"]["commit"] = "bad"
    (checkout / db.MANIFEST).write_bytes(storage.pretty(bad))
    with pytest.raises(ValueError, match="commit"):
        db.load(checkout)
    (checkout / db.MANIFEST).write_bytes(manifest + b" ")
    with pytest.raises(ValueError, match="Manifest mismatch"):
        db.load(checkout)
    symlink = Path("link")
    symlink.symlink_to(storage.INDEX)
    with pytest.raises(ValueError, match="Unsafe"):
        storage.read(symlink)
    with pytest.raises(ValueError, match="Unsafe"):
        storage.replace(symlink, b"")


@pytest.mark.parametrize(("field", "value"), [("sha256", "0" * 64), ("commit", "a" * 40)])
def test_verify_candidate_transform_before_selection(checkout, field, value):
    before = db.load()
    path = checkout / db.MANIFEST
    manifest = json.loads(path.read_bytes())
    manifest["pipeline"][field] = value
    path.write_bytes(storage.pretty(manifest))
    with pytest.raises(ValueError, match="Candidate transform"):
        db.validate(checkout)
    with pytest.raises(ValueError, match="Candidate transform"):
        db.promote(checkout, storage.digest(before[2]), storage.digest(path.read_bytes()))
    assert db.load() == before


def test_unrelated_export_change_cannot_promote(checkout):
    active = db.load()
    payload = json.loads(active[1])
    payload["sources"][0]["sha256"] = "a" * 64
    raw = db.prices.encode(payload)
    (checkout / db.PAYLOAD).write_bytes(raw)
    (checkout / db.MANIFEST).write_bytes(db.describe(raw))
    result = db.validate(checkout)
    assert not result["changed"]
    assert not db.promote(checkout, result["previous"], result["candidate"])
    assert db.load() == active


def test_failed_manifest_replacement_preserves_candidate(checkout, monkeypatch):
    active = db.load()
    prior = db.load(checkout)
    payload = json.loads(prior[1])
    payload["series"][0]["values"][1] = [202, 202]
    raw = db.prices.encode(payload)

    def export(output):
        (output / db.PAYLOAD).write_bytes(raw)

    monkeypatch.setattr(db.prices, "refresh", export)

    def interrupt(path, content):
        if path.name == db.MANIFEST:
            raise OSError("failed manifest write")
        storage.replace(path, content)

    with monkeypatch.context() as patch:
        patch.setattr(db, "replace", interrupt)
        with pytest.raises(OSError, match="failed manifest write"):
            db.refresh(checkout)
    assert db.load(checkout) == prior
    assert db.refresh(checkout)["changed"]
    assert db.load(checkout)[1] == raw
    fresh = checkout.with_name("new")
    assert db.refresh(fresh) == db.validate(fresh)
    assert db.load() == active


@pytest.mark.usefixtures("checkout")
def test_active_reference_must_match_manifest():
    index = storage.selection()
    index["active"]["prices"]["sha256"] = "0" * 64
    storage.replace(storage.INDEX, storage.pretty(index))
    with pytest.raises(ValueError, match="Invalid active snapshot reference"):
        db.load()


@pytest.mark.usefixtures("full_checkout")
@pytest.mark.parametrize("profile", ["fixtures", "production"])
def test_prepare_independent_editions(monkeypatch, profile):
    index = storage.selection()
    index["active"]["sample"] = {"edition": "v1"}
    storage.INDEX.write_bytes(storage.pretty(index))
    command = ["prepare", "--profile", profile]
    if profile == "production":
        command.extend(["--manifest", str(storage.INDEX)])

    def unavailable(_profile):
        raise ValueError("Invalid sample")

    monkeypatch.setitem(catalog.LOADERS, "sample", unavailable)
    assert isinstance(runner.invoke(app, command).exception, ValueError)
    assert not storage.PREPARED.exists()

    prices = []
    for version in ("v1", "v2"):
        index["active"]["sample"]["edition"] = version
        storage.INDEX.write_bytes(storage.pretty(index))
        raw = storage.pretty({"version": version, "profile": profile})
        sample = catalog.Dataset(version, raw)
        monkeypatch.setitem(catalog.LOADERS, "sample", lambda _, data=sample: data)
        result = runner.invoke(app, command)
        assert result.exit_code == 0, result.exception
        datasets = json.loads(storage.read(storage.PREPARED / "build.json"))["datasets"]
        assert datasets["sample"] == {"edition": version, "sha256": storage.digest(raw)}
        assert storage.read(storage.PREPARED / "sample.json") == raw
        prices.append((datasets["prices"], storage.read(storage.PREPARED / "prices.json")))
    assert prices[0] == prices[1]
