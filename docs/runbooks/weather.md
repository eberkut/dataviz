# Measure weather coverage

The [weather workflow](../../.github/workflows/weather.yml) produces temporary research
artifacts. It has read access to repository contents and no deployment permissions. Neither the
regular site build nor a price refresh downloads weather records.

## Choose a run

In **Actions → Measure weather coverage → Run workflow**, select `main` and a scope.

| Scope | Work |
| --- | --- |
| `inventory` | Read the catalogue and report missing years. Also runs monthly. |
| `smoke` | Reduce groups 29, 75 and 973. Check the reference counts in Python and Chromium. |
| `national` | Run the same smoke checks first, then process the remaining groups, five at a time. |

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

## Recover a partial run

A failed group leaves the others running but blocks the national report.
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
for national runs, collection.

## Read the report

Download the inventory and the relevant report within seven days. The smoke report covers
only the reference groups, even during a national run. Use the **collect** report for national
totals. Review these fields before choosing storage or qualifying any geography.

- Inspect `groups` for station histories, missing periods, provisional counts, exclusions,
  peak resident memory and `sampledPeakScratchBytes`. Scratch space is sampled every 250 ms,
  excludes the output directory and can miss short peaks. Compare the station coordinates with
  [station metadata](https://www.data.gouv.fr/datasets/informations-sur-les-stations-metadonnees)
  on a map. Investigate relocations and unexpected gaps.
- Compare `payloadBytes` with `snapshotBytes`. Station payloads cover all twenty years.
  The rollover simulation compares 2006–2024 with 2007–2025 to measure reuse on real,
  completed years. It estimates compressed bytes before Git overhead.
- Record elapsed time and sum the individual job durations from the Actions run. The report's
  `processingMinutes` excludes runner setup, artifact transfers and browser validation.

For the three-group check on 23 December 2026, 60 stations required 1,834,370 compressed
bytes. The median was 27,383 bytes, the 95th percentile 63,253 and the largest 66,956.
Thirteen stations met the full-period screen. Sixteen lacked sufficient daytime coverage
and 31 awaited clock verification. The rollover retained 1,584,064 bytes and added 135,231.
The three reductions took 130 seconds in total on a local machine, including downloads.
Peak resident memory reached 1,301,252 KiB. A repeat with local source files sampled up
to 515,888,274 bytes of scratch space. These figures describe the sample only. Measure
runner costs separately in Actions.

### National capacity measurement

The [23 December 2026 run](https://github.com/eberkut/dataviz/actions/runs/51329590796)
processed 419 compressed files (8,299,302,362 bytes) across 105 groups. All 108 jobs passed on
the first attempt in 21 min 01 s. Job durations summed to 85 min 55 s. Peak reducer memory was
1,360,652 KiB and sampled scratch space reached 4,993,778,565 bytes.

Of 2,686 station IDs, 895 met the full-period screen, 1,385 lacked coverage and 406 awaited
clock checks. The median station payload was 20,907 bytes, the 95th percentile 51,381 and
the largest 95,701. These are measurements from the first manifest format. That run predates
the source probes, station census and location checks. Use it for sizing. Assess eligibility
again for the selected dates and station histories.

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

## Cross-check the clocks and rainfall

Download the 2020–2024 hourly partitions for group 29 and groups 971–975 and 984–988,
the six-minute partitions for 29 and 973, and the 2024 SYNOP archive from the
[listed sources](../methodology/weather.md#sources-and-scope). Keep the original filenames
under `.local/alignment/`. The comparison reads the compressed files directly.

```bash
uv run --locked python - <<'PY'
from pathlib import Path
from dataviz.pipelines.weather.alignment import classification, offsets, rainfall

folder = Path(".local/alignment")
for hourly in sorted(folder.glob("H_*_previous-2020-2024.csv.gz")):
    print(hourly.name, offsets(hourly, folder / "synop_2024.csv.gz"))
for code, ids in {"29": ["29075001", "29216001"], "973": ["97307001", "97308001"]}.items():
    suffix = f"{code}_previous-2020-2024.csv.gz"
    hourly, minutes = folder / f"H_{suffix}", folder / f"MN_{suffix}"
    print(rainfall(hourly, minutes, ids))
    print(classification(hourly, minutes, metropolitan=code == "29"))
PY
```

Each temperature row gives the station, WMO code, month, offset, sample count and exact
matches. Each rainfall row gives the station, wet hours, interval-end and interval-start
matches, number of 0.1 mm discrepancies and largest absolute interval-end difference.

The [classification check](../methodology/weather.md#when-do-the-records-disagree-about-rain)
groups hours by hourly quality flag. Read each row as flag, complete six-minute hours, usable
hourly records, unequal amounts, wet only at six minutes and wet only at one hour. A null flag
marks a missing or unusable hourly counterpart. The disagreements list gives the station, source
time, six-minute sum, hourly amount and hourly flag. Walk rows report whether any hourly flag was
9, paired days, dry walks by each source in the same order, wet walks unique to each source
and walks with at most 0.1 mm in each series.

For the [Pacific stations](../methodology/weather.md#overseas-clocks), download the five
2024 NOAA CSVs into the same local directory. Replace `ID` in
`https://noaa-global-hourly-pds.s3.amazonaws.com/2024/ID.csv` with the eleven-digit NOAA
identifier. The output lists month, shift in minutes, sample count and exact matches.

```bash
uv run --locked python - <<'PY'
from pathlib import Path
from dataviz.pipelines.weather.alignment import pacific_offsets

folder = Path(".local/alignment")
for station, code in {
    "98613001": "91753099999", "98715002": "91938099999", "98723001": "91925099999",
    "98719005": "91948099999", "98821001": "91590099999",
}.items():
    hourly = folder / f"H_{station[:3]}_previous-2020-2024.csv.gz"
    print(station, pacific_offsets(hourly, station, folder / f"{code}.csv"))
PY
```

## Inspect the Brittany study locally

Use the [local toolchain](../../CONTRIBUTING.md#local-preview) and the six
[dated sites](../../data/weather/study/README.md). No download from Météo-France or GitHub
Actions is needed. From the repository root, validate the grids and start the study.

```sh
uv run --locked python -m dataviz.pipelines.weather check-study
npm --prefix web run study:dev
```

Open `/dataviz/dehors-quand-meme/` on the reported local server. To exercise the static
build, stop the development server and run the following commands. Playwright starts and
stops its own preview. The last command leaves a preview running for manual inspection.

```sh
npm --prefix web run study:build
npm --prefix web run study:test
npm --prefix web run study:preview
```

The [study configuration](../../web/study.config.mjs) builds into `web/.local/study/`.
Neither regular site profile includes these routes, grids or scripts. Keep the study out of
the Pages artifact.

The static example and the interactive page use the same grid and model. In the browser’s
network panel, check that changing the time or date reuses the loaded grid. Adding a comparison
should fetch only the second grid. The [loader](../../web/src/projects/weather/stations.ts)
checks the compressed size and digest, limits decompression and validates the readings.
Switch stations while a request is pending and check that only the latest selection appears.

To reconstruct the files from the original observations and dated positions, follow the
[replay instructions](../../data/weather/study/README.md).
