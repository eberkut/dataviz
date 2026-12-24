"""Offline smoke matrix, inventory transfer and collector boundaries."""

import gzip
import json
import shutil
import subprocess
import sys
from functools import partial
from pathlib import Path
from threading import Event

import httpx2
import pytest
from typer.testing import CliRunner

from dataviz import storage
from dataviz.pipelines.weather import __main__ as cli
from dataviz.pipelines.weather import batch, evidence, report, source
from dataviz.pipelines.weather import observations as obs

STATIONS = {"29": "29075001", "75": "75114001", "973": "97301001"}


def payload(code):
    rows = [obs.HEADER]
    readings = ["0;1", "1;0", "0;9", "0.1;9", "NaN;1", "1;2", "-1;1", ";", "0.1;1"]
    for i, reading in enumerate(readings):
        rows.append(f"{STATIONS[code]};A;1;2;3;2006010100{i * 6:02d};{reading}".encode())
    return gzip.compress(b"\n".join(rows) + b"\n")


def resource(code):
    return {
        "id": code,
        "title": "data",
        "url": source.PREFIX + f"MN_{code}_2006-2025.csv.gz",
        "format": "csv.gz",
        "checksum": None,
        "filesize": len(payload(code)),
        "last_modified": "2026-01-01",
        "extras": {},
    }


def catalogue() -> dict:
    return {
        "id": source.DATASET,
        "license": "lov2",
        "organization": {"name": "Météo-France"},
        "resources": [*map(resource, source.SMOKE), {"title": "documentation", "format": "pdf"}],
    }


def test_discovery(monkeypatch):
    raw = storage.pretty(catalogue())
    with pytest.raises(ValueError, match="Missing"):
        source.parse(raw, "national")
    monkeypatch.setattr(source, "BASELINE", set(source.SMOKE))
    dup = catalogue()
    dup["resources"][1]["id"] = "29"
    with pytest.raises(ValueError, match="Duplicate"):
        source.parse(storage.pretty(dup), "smoke")
    result = source.parse(raw, "national")
    assert result["groups"] == ["29", "75", "973"]
    assert result["excluded"] == ["documentation"]
    assert result["missingYears"]["75"] == []
    with pytest.raises(ValueError, match="dataset"):
        source.parse(b'{"id":"other"}', "smoke")
    for resources in [
        [],
        [resource("29")] * 2,
        [resource("29") | {"url": "https://other.invalid"}],
    ]:
        with pytest.raises(ValueError, match=r"Missing|overlapping|Unexpected"):
            source.parse(storage.pretty(catalogue() | {"resources": resources}), "smoke")


@pytest.fixture
def smoke(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    root = Path(".local/weather")
    inventory = root / "inventory.json"
    groups = root / "groups"

    def respond(request):
        if request.url == source.CATALOGUE:
            return httpx2.Response(200, json=catalogue())
        return httpx2.Response(200, content=payload(request.url.path.split("_")[-2]))

    monkeypatch.setattr(
        httpx2,
        "Client",
        partial(httpx2.Client, transport=httpx2.MockTransport(respond), trust_env=False),
    )
    cli.inventory("smoke", inventory)
    for code in source.SMOKE:
        cli.group(inventory, code, groups)
    monkeypatch.setattr(batch, "REFERENCES", {"29075001": [0] * 4, "75114001": [0] * 4})
    return inventory, groups


def test_end_to_end(smoke):
    inventory, groups = smoke
    output = inventory.with_name("report.json")
    cli.collect(inventory, groups, output, smoke_only=True)
    result = json.loads(output.read_text())
    assert result["stationCount"] == 3
    assert result["strictReference"] == batch.REFERENCES
    assert result["referenceStatusCounts"]["29075001"] == [12600, 0, 0, 0, 0]
    assert result["common"] == batch.REFERENCES
    station = result["groups"][0]["stations"][0]
    assert station["known"] == 5
    assert station["provisional"] == 2
    assert station["completeDays"] == 0
    values = batch.decode(groups / "29-29075001.bin", station)
    assert values[:9].tolist() == [1, 2, 3, 4, 0, 0, 0, 0, 2]
    assert report.collect(inventory, groups, smoke_only=False) == result
    with pytest.raises(ValueError, match="below"):
        cli.destination(Path("web/dist/file"))
    with pytest.raises(ValueError, match="Unknown"):
        cli.group(inventory, "../../", groups)


def test_group_integrity(smoke, monkeypatch):
    inventory, groups = smoke

    def verify(reason):
        with pytest.raises(ValueError, match=reason):
            report.collect(inventory, groups, smoke_only=False)

    monkeypatch.setitem(batch.REFERENCES, "75114001", [1] * 4)
    verify("Reference")
    (groups / "extra.bin").touch()
    verify("Unexpected station files")
    file = groups / "75.json"
    group = json.loads(file.read_text())
    station = group["stations"][0]
    for reason, changes in [
        ("Invalid group", {"inventory": "stale"}),
        ("Empty group", {"stations": []}),
        ("duplicate", {"stations": [station, station]}),
        ("coverage", {"stations": [station | {"known": 0}]}),
        ("digest", {"stations": [station | {"bytes": 0}]}),
    ]:
        file.write_text(json.dumps(group | changes))
        verify(reason)
    (groups / "75-75114001.bin").rename(groups / "75-29075001.bin")
    file.write_text(json.dumps(group | {"stations": [station | {"id": "29075001"}]}))
    verify("several groups")
    file.unlink()
    verify("Group set")


def test_grid_corruption(tmp_path):
    path = tmp_path / "test.bin"
    for data in [b"short", bytes([5]) * obs.SLOTS]:
        raw = gzip.compress(data)
        path.write_bytes(raw)
        with pytest.raises(ValueError, match="grid"):
            batch.decode(path, {"sha256": storage.digest(raw), "bytes": len(raw)})


def test_source_integrity(smoke):
    inventory, groups = smoke
    data = json.loads(inventory.read_text())
    record = data["resources"][0]
    for change, reason in [
        ({"size": 0}, "Resource changed"),
        ({"url": "bad"}, "Invalid inventory"),
    ]:
        data["resources"] = [record | change]
        inventory.write_text(json.dumps(data))
        with pytest.raises(ValueError, match=reason):
            cli.group(inventory, "29", groups)
    data["resources"] = []
    inventory.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="No station"):
        cli.group(inventory, "29", groups)


def test_cli():
    result = subprocess.run(
        [sys.executable, "-m", "dataviz.pipelines.weather", "--help"],
        capture_output=True,
        check=True,
    )
    assert b"inventory" in result.stdout
    assert (
        CliRunner().invoke(cli.app, ["inventory", "--scope", "bad", "--output", "f"]).exit_code == 2
    )


def test_grid_contract():
    properties = json.loads(Path("schemas/weather-group.json").read_text())["properties"]
    assert properties["version"]["const"] == batch.VERSION
    assert properties["grid"]["const"] == batch.GRID


def test_missing_group_and_decade(monkeypatch):
    monkeypatch.setattr(source, "BASELINE", frozenset((*source.SMOKE, "93")))
    data = catalogue()
    raw = storage.pretty(data)
    assert source.parse(raw, "inventory")["missingGroups"] == ["93"]
    with pytest.raises(ValueError, match="93"):
        source.parse(raw, "national")

    def decade(code, period):
        return resource("29") | {
            "id": code + period,
            "url": source.PREFIX + f"MN_{code}_{period}.csv.gz",
        }

    # The known gap in Seine-Saint-Denis must remain visible and cannot excuse another group.
    data["resources"].extend([decade("93", "2006-2009"), decade("93", "2020-2025")])
    reviewed = source.parse(storage.pretty(data), "national")
    assert reviewed["missingYears"]["93"] == list(range(2010, 2020))
    assert reviewed["unexpectedMissingYears"] == {}
    data["resources"][0] = decade("29", "2006-2009")
    data["resources"].append(decade("29", "2020-2025"))
    raw = storage.pretty(data)
    assert source.parse(raw, "inventory")["unexpectedMissingYears"] == {
        "29": list(range(2010, 2020))
    }
    with pytest.raises(ValueError, match="29"):
        source.parse(raw, "national")
    with pytest.raises(ValueError, match="29"):
        source.parse(raw, "smoke")
    data["resources"].pop(1)
    assert "75" in source.parse(storage.pretty(data), "inventory")["missingGroups"]


def test_scratch_sampler_keeps_transient_spill(tmp_path, monkeypatch):
    stop = Event()
    folder = tmp_path / "duckdb.tmp"
    folder.mkdir()
    spill = folder / "spill"
    spill.write_bytes(b"busy")
    (tmp_path / "input").write_bytes(b"raw")

    def next_sample(timeout):
        assert timeout == 0.25
        if spill.exists():
            spill.unlink()
            return False
        return True

    monkeypatch.setattr(stop, "wait", next_sample)
    assert batch._scratch_peak(tmp_path, stop) == 7


def test_receipts_and_station_census(smoke):
    inventory, groups = smoke
    file = groups / "29.json"
    group = json.loads(file.read_text())
    receipt = group["sources"][0]
    station = group["stations"][0]
    for reason, changes in [
        ("sha256", {"sources": [{"id": receipt["id"]}]}),
        ("locations", {"stations": [station | {"locations": []}]}),
        ("bounds", {"stations": [station | {"lastSlot": 10}]}),
        ("evidence", {"sources": [receipt | {"usableRows": 10}]}),
        ("Usable rows", {"sources": [receipt | {"usableRows": 0}]}),
        ("Usable rows", {"sources": [receipt | {"usableRows": 6}]}),
        ("census", {"sources": [receipt | {"stationIds": ["29075001", "29075002"]}]}),
        ("census", {"census": batch.census({"29075002"})}),
    ]:
        file.write_text(json.dumps(group | changes))
        with pytest.raises(ValueError, match=reason):
            report.collect(inventory, groups, smoke_only=False)


@pytest.mark.parametrize("second_label", [b"A", b"B"])
def test_repeated_quarter(smoke, monkeypatch, second_label):
    inventory, groups = smoke
    # Repeat 90 complete days. Per-slot evidence would exceed the manifest size limit.
    rows = [obs.HEADER]
    for slot in range(90 * 240):
        stamp = obs.DATES[slot // 240]
        hour, minute = divmod(slot % 240, 10)
        row = f"29075001;A;1;2;3;{stamp:%Y%m%d}{hour:02}{minute * 6:02};0;1".encode()
        rows.extend([row, row.replace(b"A", second_label)])
    body = gzip.compress(b"\n".join(rows) + b"\n")
    transport = httpx2.MockTransport(lambda _: httpx2.Response(200, content=body))
    monkeypatch.setattr(
        source, "client", lambda: httpx2.Client(transport=transport, trust_env=False)
    )
    data = json.loads(inventory.read_text())
    data["resources"][0]["size"] = len(body)
    inventory.write_bytes(storage.pretty(data))
    if second_label == b"B":
        # Two simultaneous station names at every slot must not produce an
        # unreadable artifact or silently truncate the location history.
        output = groups / "conflicting"
        with pytest.raises(ValueError, match="collector size limit"):
            cli.group(inventory, "29", output)
        assert not (output / "29.json").exists()
        return
    for code in ("75", "973"):
        path = groups / f"{code}.json"
        group = json.loads(path.read_text())
        group["inventory"] = storage.digest(inventory.read_bytes())
        path.write_bytes(storage.pretty(group))
    cli.group(inventory, "29", groups)
    monkeypatch.setitem(batch.REFERENCES, "29075001", [7] * 4)
    result = report.collect(inventory, groups, smoke_only=False)
    station = result["groups"][0]["stations"][0]
    assert station["known"] == station["duplicates"] == 21600
    assert len(station["repeated"]) == 1
    assert station["repeated"][0]["discarded"] == 21600


@pytest.mark.parametrize("reason", ["duplicates", "conflicts"])
def test_period_with_repeated_slots(smoke, reason):
    inventory, groups = smoke
    file = groups / "29.json"
    group = json.loads(file.read_text())
    station = group["stations"][0]
    station[reason] = 1
    station["repeated"] = [
        {"year": 2006, "duplicates": 1, "conflicts": 0, "conflictingRecords": 0, "discarded": 1}
        if reason == "duplicates"
        else {
            "year": 2006,
            "duplicates": 0,
            "conflicts": 1,
            "conflictingRecords": 2,
            "discarded": 1,
        }
    ]
    group["sources"][0]["usableRows"] = 6
    file.write_text(json.dumps(group))
    report.collect(inventory, groups, smoke_only=False)
    for count in (4, 9):
        group["sources"][0]["usableRows"] = count
        file.write_text(json.dumps(group))
        with pytest.raises(ValueError, match="Usable rows"):
            report.collect(inventory, groups, smoke_only=False)
    station["repeated"][0]["discarded"] = 4
    group["sources"][0]["usableRows"] = 9
    file.write_text(json.dumps(group))
    with pytest.raises(ValueError, match="Invalid repeated readings"):
        report.collect(inventory, groups, smoke_only=False)
    station["repeated"] = []
    group["sources"][0]["usableRows"] = 5
    file.write_text(json.dumps(group))
    with pytest.raises(ValueError, match="Repeated readings disagree"):
        report.collect(inventory, groups, smoke_only=False)


def test_locations_must_cover_known_readings(smoke):
    inventory, groups = smoke
    file = groups / "29.json"
    group = json.loads(file.read_text())
    station = group["stations"][0]

    def set_runs(*spans: tuple[int, int]):
        locations = [["A", 1, 2, 3, start, end] for start, end in spans]
        station.update(
            locations=locations,
            locationChanges=obs.location_changes(locations),
            firstSlot=spans[0][0],
            lastSlot=spans[-1][1],
        )
        file.write_text(json.dumps(group))
        report.collect(inventory, groups, smoke_only=False)

    # Slots 4 through 7 and all slots after 8 are unknown.
    set_runs((0, 3), (8, 10))
    set_runs((0, 4), (4, 8))
    with pytest.raises(ValueError, match="shared by two locations"):
        set_runs((0, 3), (3, 8))
    with pytest.raises(ValueError, match="outside location"):
        set_runs((10, 18))
    with pytest.raises(ValueError, match="outside location"):
        set_runs((0, 1), (3, 8))
    with pytest.raises(ValueError, match="after last location"):
        set_runs((0, 7))


def test_period_totals(smoke):
    inventory, groups = smoke
    data = json.loads(inventory.read_text())
    first = data["resources"][0]
    data["resources"][:1] = [
        first | {"period": "2000-2009"},
        first | {"id": "later", "period": "2010-2025"},
    ]
    records = data["resources"][:2]
    group = json.loads((groups / "29.json").read_text())
    original = group["sources"][0]
    group["sources"].append(original | {"id": "later", "usableRows": 0})
    evidence.verify(group, records)
    station = group["stations"][0]
    station["repeated"] = [
        {"year": 2006, "duplicates": 1, "conflicts": 0, "conflictingRecords": 0, "discarded": 1}
    ]
    station["duplicates"] = 1
    group["sources"][0]["usableRows"] += 1
    evidence.verify(group, records)
    group["sources"][1]["usableRows"] = 1
    with pytest.raises(ValueError, match="Usable rows"):
        evidence.verify(group, records)
    group["sources"][1]["usableRows"] = 0
    station["repeated"][0]["year"] = 2025
    group["sources"][1]["stationIds"] = ["29075002"]
    group["sources"][0]["usableRows"] -= 1
    with pytest.raises(ValueError, match="Repeated readings missing"):
        evidence.verify(group, records)
    station.update(repeated=[], duplicates=0)
    group["sources"][1]["stationIds"] = ["29075001"]
    # A balanced transfer preserves the group total while corrupting both periods.
    group["sources"][0]["usableRows"] -= 1
    group["sources"][1]["usableRows"] += 1
    with pytest.raises(ValueError, match="Usable rows"):
        evidence.verify(group, records)
    group["sources"][0]["stationIds"] = ["29075002"]
    with pytest.raises(ValueError, match="missing from source period"):
        evidence.verify(group, records)
    group["sources"][0].update(stationIds=["29075001"], usableRows=0)
    group["sources"][1]["usableRows"] = 0
    records[0]["period"] = "2007-2009"
    with pytest.raises(ValueError, match="outside source periods"):
        evidence.verify(group, records)


def test_mutable_object_revision(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    root = Path(".local/weather")
    inventory = root / "inventory.json"
    groups = root / "groups"
    data = catalogue()
    item = data["resources"][0]
    item["url"] = source.PREFIX + "MN_29_latest-2006-2026.csv.gz"
    item["extras"]["analysis:checksum"] = "stale"
    item["filesize"] = 1  # stale catalogue length
    version = '"multipart-2"'
    body = payload("29")

    def respond(request):
        if request.url == source.CATALOGUE:
            return httpx2.Response(200, json=data)
        return httpx2.Response(200, content=body, headers={"etag": version})

    monkeypatch.setattr(
        httpx2,
        "Client",
        partial(httpx2.Client, transport=httpx2.MockTransport(respond), trust_env=False),
    )
    cli.inventory("smoke", inventory)
    cli.group(inventory, "29", groups)
    first = json.loads((groups / "29.json").read_text())
    receipt = first["sources"][0]
    assert receipt["etag"] == version
    assert receipt["binding"] == "etag"
    assert receipt["bytes"] == len(body)
    assert receipt["inScopeRows"] == receipt["rows"] == 9
    version = '"same-size-revision"'
    with pytest.raises(ValueError, match="Resource changed"):
        cli.group(inventory, "29", groups)

    # A new batch may have an extra out-of-period day. Its station series is unchanged.
    body = gzip.compress(gzip.decompress(body) + b"29075001;A;1;2;3;202601010000;1;1\n")
    cli.inventory("smoke", inventory)
    cli.group(inventory, "29", groups)
    second = json.loads((groups / "29.json").read_text())
    assert second["sources"][0]["rows"] == 10
    assert second["sources"][0]["inScopeRows"] == 9
    assert second["stations"] == first["stations"]
    assert second["sources"][0]["sha256"] != receipt["sha256"]

    body = gzip.compress(gzip.decompress(body).replace(b"200601010000;0", b"200601010000;1"))
    cli.inventory("smoke", inventory)
    cli.group(inventory, "29", groups)
    third = json.loads((groups / "29.json").read_text())
    assert third["stations"][0]["sha256"] != first["stations"][0]["sha256"]

    # Remove a non-reference station from both outputs. The pre-emission census survives.
    body = gzip.compress(gzip.decompress(body) + b"29075002;B;1;2;3;202501010000;0;2\n")
    cli.inventory("smoke", inventory)
    for code in source.SMOKE:
        if code != "29":
            body = payload(code)
        cli.group(inventory, code, groups)
    file = groups / "29.json"
    changed = json.loads(file.read_text())
    assert changed["stations"].pop()["id"] == "29075002"
    (groups / "29-29075002.bin").unlink()
    file.write_text(json.dumps(changed))
    with pytest.raises(ValueError, match="Station census"):
        report.collect(inventory, groups, smoke_only=True)


def test_unavailable_probe():
    record = {"url": source.PREFIX, "size": 1}
    with httpx2.Client(
        transport=httpx2.MockTransport(lambda _: httpx2.Response(405)), trust_env=False
    ) as client:
        source._probe(client, record)
    assert record["probe"] is None
    assert source.binding(record, {"bytes": 1}) == "unverified"


def test_same_size_without_validator():
    record = {"size": 1, "id": "mutable", "probe": {"length": "1", "etag": None}}
    for body in (b"a", b"b"):
        received = {"bytes": len(body), "etag": None, "sha256": storage.digest(body)}
        assert source.binding(record, received) == "unverified"
    record["probe"]["lastModified"] = "Mon, 01 Jan 2024 00:00:00 GMT"
    with pytest.raises(ValueError, match="Resource changed"):
        source.binding(record, {"bytes": 1, "lastModified": "Tue, 02 Jan 2024 00:00:00 GMT"})


def test_reconcile_failed_and_retried_groups(tmp_path):
    inventory = tmp_path / "inventory.json"
    inventory.write_text(json.dumps({"groups": ["29", "75", "973", "01"]}))
    jobs = tmp_path / "jobs.json"
    artifacts = tmp_path / "artifacts.json"

    jq = shutil.which("jq")
    assert jq

    def run(history, files):
        jobs.write_text(json.dumps(history))
        artifacts.write_text(json.dumps(files))
        result = subprocess.run(  # noqa: S603 - Execute only the checked-in diagnostic.
            [
                jq,
                "-n",
                "--slurpfile",
                "inventory",
                inventory,
                "--slurpfile",
                "jobs",
                jobs,
                "--slurpfile",
                "artifacts",
                artifacts,
                "-f",
                ".github/weather-attempts.jq",
            ],
            check=True,
            capture_output=True,
        )
        return json.loads(result.stdout)

    job = {"run_id": 101, "run_attempt": 1, "conclusion": "success"}
    history = [
        job | {"name": "inventory"},
        job | {"name": "smoke (29)"},
        job | {"name": "smoke (75)", "conclusion": "failure"},
        job | {"name": "smoke (973)"},
    ]
    files = [
        {"name": "inventory-101-1", "expired": False},
        {"name": "group-101-1-smoke-29", "expired": False},
        {"name": "group-101-1-smoke-973", "expired": True},
    ]
    first = run(history, files)
    assert first["gaps"] == ["75", "973", "01"]
    assert first["groups"][1]["conclusion"] == "failure"
    assert first["groups"][2]["artifact"] == "expired"
    assert first["groups"][3]["conclusion"] == "unmeasured"
    history.append(job | {"name": "smoke (75)", "run_attempt": 2})
    files.append({"name": "group-101-1-smoke-75", "expired": False})
    second = run(history, files)
    assert second["batch"] == "101-1"
    assert len(second["groups"][1]["attempts"]) == 2
    assert second["gaps"] == ["973", "01"]
    history.extend(
        [
            job | {"name": "validate-smoke", "run_attempt": 2},
            job | {"name": "national (01)", "run_attempt": 2, "conclusion": "failure"},
            job | {"name": "collect", "run_attempt": 2, "conclusion": "skipped"},
        ]
    )
    files.extend(
        [
            {"name": "report-101-1-validate-smoke", "expired": False},
            {"name": "report-101-2-validate-smoke", "expired": True},
        ]
    )
    inventory.write_text(json.dumps({"groups": ["29", "75", "973"]}))
    mismatch = run(history, files)
    assert mismatch["unexpected"]["national (01)"][0]["conclusion"] == "failure"
    assert mismatch["validation"][0]["artifact"] == "expired"
    assert mismatch["collection"][0]["artifact"] == "missing"
    assert mismatch["collection"][0]["candidate"] == "missing"
    files.append({"name": "weather-candidate-101-2", "expired": False})
    history.append(job | {"name": "collect", "run_attempt": 3})
    assert [row["candidate"] for row in run(history, files)["collection"]] == ["present", "missing"]
    inventory.write_text(json.dumps({"groups": ["29", "75", "973", "01"]}))
    history.append(job | {"name": "inventory", "run_attempt": 4})
    third = run(history, files)
    assert third["batch"] == "101-4"
    assert third["collection"] == []
    assert third["gaps"] == ["29", "75", "973", "01"]
