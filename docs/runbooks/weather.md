# Refresh weather observations

The [weather workflow](../../.github/workflows/weather.yml) checks for revisions to the
2006–2025 edition. A complete national run produces a candidate for review. The workflow
has read access to the repository and cannot change the active edition or deploy the site.
Regular site builds use the [selected files](../../data/weather/README.md) offline.

For a routine update, [review the candidate](#review-a-candidate) from a successful
national run. Rebuild it locally if you need to inspect individual site records or
resolve a change in the station roster. Run local commands from the repository root
with the [locked toolchain](../../CONTRIBUTING.md#local-preview).

The station finder uses two geographic files alongside the station directory. You can
[rebuild the commune index](#rebuild-the-commune-index) or
[verify the regional outlines](#verify-the-regional-outlines) without downloading observations.

## Choose a run

In **Actions → Refresh weather → Run workflow**, select `main` and a scope.

| Scope | Work |
| --- | --- |
| `inventory` | Read the catalogue and report missing years. Also runs monthly. |
| `smoke` | Reduce groups 29, 75 and 973. Check the reference counts in Python and Chromium. |
| `national` | Check the smoke groups, process the rest five at a time, then verify the candidate. |

On the 11th of each month at 07:23 UTC, the workflow checks the inventory. On 18 February
at 07:23 UTC it also runs a full national refresh to catch revisions to earlier years.
The schedule does not advance the reporting period. Before rolling forward, check that
the publisher has completed the new year, review the dated positions and clock evidence,
and update the grid dates, reference calculations and browser edition together.

Review the inventory before requesting a national run. Check file sizes, period boundaries and the
monthly summary of added and missing groups. Inspect `unexpectedMissingYears` for new gaps relative
to the 23 December 2026 inventory. Group 93 already lacked 2010–2019. Resolve new gaps in the
selected groups before processing them. The workflow rejects more than 256 groups. A national run
reads about 8.3 GB of compressed observations at the December 2026 inventory size.

## Check the downloaded objects

For smoke and national runs the inventory probes the selected `latest` and `previous`
objects with up to five concurrent HEAD requests. Each reduction records the GET time, actual
bytes, SHA-256, ETag and Last-Modified. A different length or a changed validator blocks the
batch. The object length takes precedence over a stale catalogue size. The catalogue's secondary
analysis checksum may describe an older, inflated CSV. Never compare it to the compressed digest.

Read `unverifiedSources` before using a report. It lists historical files and any downloads without
a strong ETag to compare against the probe. A changed Last-Modified blocks a retry when the probe
supplied one. Missing or unchanged dates cannot rule out a same-size revision. Treat the batch as
measurements taken at different times. Compare the downloaded hashes between runs. When they change,
compare station hashes, location histories and QA counts. Appends after 2025 can change the file
without changing the series.

Each source records total, in-scope and usable rows before deduplication, plus the distinct
station IDs in the edition. An input without in-scope rows carries an exclusion reason.
The collector checks the union and its digest against the emitted stations, verifies location
bounds and recomputes coverage from the grids. Every known reading must belong to exactly one
location. Two location records may share a boundary slot only if its reading is unknown.
The station’s `repeated` list gives annual counts of
exact copies, conflicting slots, distinct records at those slots and discarded usable rows.
Exact copies of a usable reading contribute one known slot. Conflicting records contribute
none. For each source period, known slots plus discarded usable rows must equal the source’s
usable row count. The collector also checks the
[reference results](../methodology/weather.md#reference-window). It cannot detect observations
the publisher never supplied.

If a group exceeds the collector’s 2,000,000-byte manifest limit, reduction stops before
upload. Check the source files for simultaneous station names or positions and frequent
metadata changes. Preserve the full history for review. Retrying unchanged files will
produce the same oversized history.

### Investigate a changed reference result

If the January check fails, keep the previous edition active. Compare the affected
source receipts and isolate the changed station, dates and six-minute slots. Recompute
the counts directly from the source with the
[interval and flag rules](../methodology/weather.md#a-complete-day).
Check for a clock shift, a location change or a reducer error before accepting a correction.
Use the combined station history for the smoke check and dated sites for the publication.

For a confirmed correction, record the old and new counts and the evidence for the
change. Review the [reference counts](../../src/dataviz/pipelines/weather/batch.py),
[Python check](../../src/dataviz/pipelines/weather/report.py),
[browser reference](../../web/tests/weather-reference.ts), affected examples and tests
together. Keep the checks enabled. Repeat smoke validation and national collection
with the reviewed expectations before considering promotion.

## Recover a partial run

A failed group leaves its matrix running but blocks the national report.
For a transient failure, choose **Re-run failed jobs** within the retention period.
Each group uses the run ID and attempt of the inventory job. A retry replaces only the
retried group's artifact for that inventory. A full rerun creates a new inventory and
separate group artifacts. If an upstream file has changed or any required artifact has
expired, start a new run instead.

To reconcile attempts, save the latest inventory artifact as `inventory.json` in a fresh local
directory. From the repository root, set `run` to the numeric run ID and `dir` to that directory.
Use an authenticated GitHub CLI with read access to Actions.

```bash
api="repos/eberkut/dataviz/actions/runs/$run"
gh api --hostname github.com --paginate "$api/jobs?filter=all&per_page=100" --jq '.jobs' > "$dir/jobs.json"
gh api --hostname github.com --paginate "$api/artifacts?per_page=100" --jq '.artifacts' > "$dir/artifacts.json"
jq -n --slurpfile inventory "$dir/inventory.json" --slurpfile jobs "$dir/jobs.json" \
  --slurpfile artifacts "$dir/artifacts.json" -f .github/weather-attempts.jq > "$dir/attempts.json"
```

Keep `attempts.json` with the inventory and source receipts. It records attempt times and
conclusions since the latest inventory. Check the batch ID against the inventory artifact name.
Inspect `gaps` for missing, expired or unsuccessful groups and `unexpected` for matrix jobs
outside the inventory. An unmeasured group has no result. Check the report artifact for each
validation and collection attempt. Even with no gaps, require a successful validation and,
for national runs, collection. For a refresh, also require a present `candidate` on the
successful collection attempt. Use the collection attempt number to identify its candidate artifact.

## Read the report

Download the inventory and the relevant report within seven days. The smoke report covers
only the reference groups, even during a national run. Use the **collect** report for national
totals. Review the collector diagnostics before comparing editions.

- Inspect `groups` for station histories, missing periods, provisional counts, exclusions,
  peak resident memory and `sampledPeakScratchBytes`. Scratch space is sampled every 250 ms,
  excludes the output directory and can miss short peaks. Compare the station coordinates with
  [station metadata](https://www.data.gouv.fr/datasets/informations-sur-les-stations-metadonnees)
  on a map. Investigate relocations and unexpected gaps.
- Use `payloadBytes` to check the size of the full-day station files exchanged between jobs.
  The [selected snapshot](../../data/weather/README.md) stores only daytime intervals at
  qualifying sites. The candidate summary reports its size including the manifest.
- Record elapsed time and sum the individual job durations from the Actions run. The report's
  `processingMinutes` excludes runner setup, artifact transfers and browser validation.

The [24 December 2026 run](https://github.com/eberkut/dataviz/actions/runs/51587287638)
processed 419 archives across 105 groups in 21 min 44 s. Job durations totalled
86 min 52 s. The largest reducer used 1,377,116 KiB of resident memory and
4,870,177,669 bytes of sampled scratch space. Use these figures to investigate changes
in runner capacity or source size.

### Preserve the evidence

Before artifacts expire, save the inventory, attempts, each group’s JSON with its
download receipts, both reports, qualification and exclusion summaries, reviewed
station catalogues and candidate manifest outside Git. Record the run, commit and
artifact digests. Check the downloaded archives against those digests before extraction.
Verify the source IDs and hashes against the manifest and keep checksums of the saved
files. The [selected snapshot](../../data/weather/README.md) can rebuild the publication
offline. Receipts alone cannot recover rejected readings or a superseded source archive.

## Reproduce national qualification

To repeat the [site screen](../methodology/weather.md#which-sites-have-enough-observations)
locally, save the batch inventory as `inventory.json` and extract
the matching smoke and national group artifacts into one flat `groups/` directory.
Keep the group JSON files alongside the station binaries. The collector report alone
cannot reproduce the grids.

The [station history](../../data/weather/positions.json) contains the names and dated positions
needed for the edition. The
[qualification command](../../src/dataviz/pipelines/weather/qualification.py) checks its SHA-256
digest and the station IDs for the requested groups. A change in the station roster stops the
refresh pending review.

Replace the example run ID with the name of the input directory under `.local/weather/`.
Choose an output directory that does not yet exist.

```sh
dir=.local/weather/51587287638
uv run --locked python -m dataviz.pipelines.weather.qualification \
  --inventory "$dir/inventory.json" --groups "$dir/groups" \
  --metadata data/weather/positions.json --output "$dir/qualified"
```

Check that `scope` in `qualified/qualification.json` is `national` and reconcile the
station counts in `groups` with the collector. Each entry in `sites` names a daytime grid.
Inspect `qualified/evidence/<group>.json` for site dates, coverage and coordinate
disagreements, including stations in `excluded`. The command also accepts a smoke batch.
For a national inventory with only the three smoke groups extracted, add `--smoke-only`.

### Update the station history

Preserve both files from the
[station catalogue](https://www.data.gouv.fr/datasets/informations-sur-les-stations-metadonnees)
outside Git. Put `fiches.json` and `fiches_type5.json` in `$dir/stations/` and repeat national
qualification with `--metadata "$dir/stations" --output "$dir/replay"`. Compare
`$dir/replay/positions.json` with the [reviewed extract](../../data/weather/README.md#files).

If either source digest has changed, verify the publisher and inspect the new records before
revising `METADATA` in the qualification module. Review the resulting changes to locations,
dates, clock evidence and eligible samples before updating the extract and its
`POSITIONS_SHA256` together. Repeat qualification against the new extract.

## Review a candidate

Extract `weather-candidate-RUN-ATTEMPT` from the successful `collect` job into an empty
`.local/candidate/weather/` directory within seven days. It must contain `manifest.json`
and one `<year>.<sha256>.gz` file per calendar year alongside it.

Alternatively, after [local qualification](#reproduce-national-qualification), run the
[snapshot packer](../../src/dataviz/pipelines/weather/snapshot.py) with a candidate directory
that does not yet exist. Keep `inventory.json` and `groups/` alongside `qualified/`.

```sh
uv run --locked python -m dataviz.pipelines.weather.snapshot pack \
  --qualified "$dir/qualified" --output .local/candidate/weather
```

Compare the output of `sha256sum .local/candidate/weather/manifest.json` with `sha256`
in the step summary or the packer output. Review changes in source hashes, added and removed sites,
exclusions and coverage. Check `changedYears` and `changedBytes` for the years that need new
files and their combined compressed size. A change to the site roster can affect every year.
A changed download need not affect the results.
Leave the selection alone if the only differences come from retrieval times or new data
outside the edition.

Check the site and exclusion counts against the
[coverage rules](../methodology/weather.md#which-sites-have-enough-observations). Each
station ID must appear among the sites or in `excluded`. Inspect `observationPositions`
in the manifest when a site's archive coordinates differ from the dated history. A move
can change the [distance shown in the finder](../methodology/weather.md#distances)
without changing any rainfall readings.

After approval, set `previous` and `expected` to the reviewed values of `previous` and
`sha256` from the summary. Run the following command locally.

```sh
uv run --locked python -m dataviz.pipelines.weather.snapshot promote \
  --candidate .local/candidate/weather --previous "$previous" --expected "$expected"
```

Promotion verifies the candidate again and stops if the active weather digest changed. It writes the
missing annual files and manifest before switching the weather entry in
[the selection](../../data/snapshots.json). Check the complete production build and
[browser tests](../../CONTRIBUTING.md#checks). Follow the
[publication runbook](publication.md#authorize-deployment) for deployment and
[live verification](publication.md#live-verification).

## Reproduce the smoke test locally

Install the [locked toolchain](../../CONTRIBUTING.md#local-preview) and Chromium.
Use a fresh output directory so no old station files can enter the comparison.
The following commands download the catalogue and three groups of observations.

```bash
web/node_modules/.bin/playwright install chromium
base=.local/weather/check
uv run --locked python -m dataviz.pipelines.weather inventory --scope smoke --output "$base/inventory.json"
for code in 29 75 973; do
  uv run --locked python -m dataviz.pipelines.weather group \
    --inventory "$base/inventory.json" --code "$code" --output "$base/groups"
done
uv run --locked python -m dataviz.pipelines.weather collect \
  --inventory "$base/inventory.json" --groups "$base/groups" --output "$base/report.json"
node web/tests/weather-reference.ts "$base/groups"
```

## Rebuild the commune index

The [builder](../../src/dataviz/pipelines/weather/places.py) reads
`.local/weather/all-places-source.json`. To replay the reviewed response offline, place it there
and skip the download. For a fresh response, preserve the previous file elsewhere first.
The following command requires curl and downloads the national list of communes and districts.

```sh
mkdir -p .local/weather
curl --fail --max-filesize 5000000 --output .local/weather/all-places-source.json \
  'https://geo.api.gouv.fr/2026/communes?type=commune-actuelle,arrondissement-municipal&fields=nom,code,codesPostaux,centre,codeParent'
```

Compare the output of `sha256sum .local/weather/all-places-source.json` with the
[reviewed digest](../../data/weather/places/README.md).
If it has changed, compare the identifiers, names, postcodes and centres with the retained
response before updating `SOURCE_SHA256` in the builder. The builder rejects a digest mismatch
and leaves any previous output in place. Only inspect the output after a successful run.

```sh
uv run --locked python -m dataviz.pipelines.weather.places &&
  sha256sum .local/weather/places.json
```

For a replay, the result must match the
[index digest](../../data/weather/places/README.md#rebuild-the-index). For an approved update,
replace `data/weather/places/places.json` with the reviewed output, update the expected digest in
[assets.py](../../src/dataviz/pipelines/weather/assets.py) and revise the source and index credits.
[Check commune and postcode search](#check-the-selected-edition-locally) in the production build.

## Verify the regional outlines

Run the following command on the compressed archive. Compare the result with the
[reviewed digest and source edition](../../data/weather/locator/README.md).

```sh
sha256sum data/weather/locator/regions-100m.geojson.gz
```

If the digest differs, check the source, edition and resolution before accepting the change.
Both build profiles check this file against the digest in
[assets.py](../../src/dataviz/pipelines/weather/assets.py). Review the map at island and
coastal stations before updating the archive, digest and source credits together.

## Check the selected edition locally

Follow the [production build and preview steps](../../CONTRIBUTING.md#interface-and-data).
Open `/dataviz/dehors-quand-meme/` on the preview server. Start with the
[La Rochelle example](../methodology/weather.md#a-fixed-departure-or-a-different-one-each-day).
Check that changing the time or date reuses the loaded grid. The
[loader](../../web/src/projects/weather/stations.ts) checks the compressed size and digest,
limits decompression and validates the readings.

- Search for `75014` and choose the arrondissement. Distances start at its centre. Check
  that the suggested station has enough complete days in the selected period. Selecting a
  point on the map should leave the distances unchanged.
- Choose a second station. The dots and list now use the intersection of complete days.
  Compare the list’s count with the table, then reload the shared URL.
- Search for `29075001` and check that Brest–Guipavas appears among the excluded
  stations. Search for `97400` and check the metropolitan scope message.

Check the network panel. Only selected stations should trigger grid downloads. After
the commune index loads, typing a place name should trigger no requests.
