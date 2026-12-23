"""Exercise a self-contained two-shard replay without any provider access."""

import json
from pathlib import Path

import duckdb
import httpx2
import pytest
from typer.testing import CliRunner

from dataviz import storage
from dataviz.__main__ import app
from dataviz.pipelines.waiting import analysis as a
from dataviz.pipelines.waiting import reproduce as w


@pytest.fixture
def parquet(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(a, "EXAMPLES", ("case",))
    monkeypatch.setattr(a, "RACES", ("case",))
    with duckdb.connect() as db:
        db.execute("""COPY (SELECT 'case' instance_id, 'p' patch_id, true resolved)
        TO 'patches.parquet'""")
        db.execute("""COPY (SELECT 'case' instance_id, 2 stop, 1 first_correct,
        false resolved, NULL final_patch_id, ['p'] step_patch_ids)
        TO 'trajectories.parquet'""")
        for shard in range(2):
            db.execute(
                """COPY (
                SELECT IF(i=6,'incomplete','case') task_name,
                'codex' agent, 'gpt-5.2@openai' model, 'trial-' || i trial_name,
                [60.,120.,180.,240.,1900.,2000.][i]::DOUBLE duration_seconds, (i=2)::INT reward
                FROM range(1,7) t(i) WHERE i%2=?
            ) TO ? (FORMAT PARQUET)""",
                [shard, f"{shard}.parquet"],
            )
    return {
        url: Path(
            url.rsplit("/", 1)[1]
            if url.startswith(w.LAG)
            else f"{int(Path(url).name.split('-')[1])}.parquet"
        )
        for url in w.INPUTS
    }


def test_reproduce_cli(parquet, monkeypatch):
    raw, supplement, exclusions = w._derive(parquet)
    assert exclusions == {"groupSize": 1}
    result = json.loads(raw)
    assert result["rewind"] == {"mini": [[2, 1, 2]], "openHands": [[2, 1, 2]]}
    assert result["race"]["byDelay"] == [0, *([1] * 30)]
    assert b"trial-" not in raw
    storage.replace(w.REFERENCE, raw)
    storage.replace(w.SUPPLEMENT, supplement)
    assert json.loads(supplement)["blindSixtieths"][:5] == [0, 30, 20, 15, 15]
    for url, path in parquet.items():
        monkeypatch.setitem(w.INPUTS, url, (path.stat().st_size, storage.digest(path.read_bytes())))

    def serve(request):
        return httpx2.Response(200, content=parquet[str(request.url)].read_bytes())

    client = httpx2.Client
    monkeypatch.setattr(
        w.httpx2,
        "Client",
        lambda **kw: client(transport=httpx2.MockTransport(serve), trust_env=False, **kw),
    )
    cli = CliRunner()
    response = cli.invoke(app, ["waiting"])
    assert response.exit_code == 0, response.exception
    assert (w.OUTPUT / "waiting.json").read_bytes() == raw
    manifest = json.loads((w.OUTPUT / "manifest.json").read_bytes())
    assert manifest["output"]["sha256"] == storage.digest(raw)
    assert len(manifest["sources"]) == 6
    monkeypatch.setattr(w, "_client", lambda: pytest.fail("A cached run needs no transport"))
    w.build()
    w.SUPPLEMENT.write_bytes(b"changed")
    with pytest.raises(ValueError, match="sensitivity"):
        w.build()
    w.REFERENCE.write_bytes(b"changed")
    with pytest.raises(ValueError, match="frozen edition"):
        w.build()
    assert (w.OUTPUT / "waiting.json").read_bytes() == raw


@pytest.mark.parametrize("filename", ["patches", "trajectories"])
def test_duplicate_keys(parquet, filename):
    del parquet
    with duckdb.connect() as db:
        db.execute(
            """COPY (SELECT * FROM read_parquet(?) CROSS JOIN range(2))
          TO 'duplicated.parquet'""",
            [f"{filename}.parquet"],
        )
        Path("duplicated.parquet").replace(f"{filename}.parquet")
        with pytest.raises(ValueError, match=r"patch grade|Duplicate run"):
            a.rewind(db, Path("trajectories.parquet"), Path("patches.parquet"))


def test_transfer_failure_keeps_redirect_private(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    w.CACHE.mkdir(parents=True)
    url = next(iter(w.INPUTS))

    def follow(request):
        if request.url.host == "huggingface.co":
            return httpx2.Response(302, headers={"Location": "https://cdn.hf.co/file?private"})
        return httpx2.Response(403)

    with httpx2.Client(
        transport=httpx2.MockTransport(follow),
        follow_redirects=True,
        event_hooks={"request": [w._check_host]},
    ) as client:
        with pytest.raises(ValueError, match="transfer failed") as exc:
            w._source(lambda: client, url)
        assert "private" not in str(exc.value)
        assert not list(w.CACHE.iterdir())


def test_published_manifest_matches_source_lock():
    manifest = json.loads((w.ROOT / "manifest.json").read_bytes())
    assert {s["url"]: (s["bytes"], s["sha256"]) for s in manifest["sources"]} == w.INPUTS
    assert manifest["excluded"] == {"groupSize": 1504}


def test_acquisition_checks(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    w.CACHE.mkdir(parents=True)
    url = next(iter(w.INPUTS))

    def serve(_request):
        return httpx2.Response(200, content=b"invalid")

    with httpx2.Client(transport=httpx2.MockTransport(serve)) as client:
        with pytest.raises(ValueError, match="pinned digest"):
            w._source(lambda: client, url)
        assert not list(w.CACHE.iterdir())
        cached = w.CACHE / ("data_" + url.split("/data/")[1].replace("/", "_"))
        cached.write_bytes(b"bad")
        with pytest.raises(ValueError, match="Invalid cached"):
            w._source(lambda: client, url)
        cached.unlink()
        cached.symlink_to(tmp_path / "outside")
        with pytest.raises(ValueError, match="Unsafe"):
            w._source(lambda: client, url)


@pytest.mark.parametrize("host", ["http://huggingface.co", "https://fakehf.co"])
def test_redirect_policy(host):
    with pytest.raises(ValueError, match="redirect"):
        w._check_host(httpx2.Request("GET", host))


def test_worked_examples_match_the_published_cohorts():
    method = Path("docs/methodology/waiting.md").read_text()
    edition = json.loads(storage.read(w.REFERENCE))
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
    counts = edition["grid"][10][9][:4]
    assert json.dumps(counts, separators=(",", ":")) in method
    assert f"{sum(counts) // 4:,} runs" in method


@pytest.mark.parametrize("column", ["task_name", "agent", "model"])
def test_missing_group_identity(parquet, column):
    del parquet
    with duckdb.connect() as db:
        db.execute(
            f"""COPY (SELECT * REPLACE (' ' AS {column}) FROM '0.parquet')
            TO 'blank.parquet'"""  # noqa: S608 - fixed column names in the test
        )
        with pytest.raises(ValueError, match="Missing task"):
            a.select(db, [Path("blank.parquet")])
