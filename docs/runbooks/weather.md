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

All jobs use the same inventory. Group artifacts contain station grids and manifests.
The collector checks group membership, source identifiers, inventory digests, station
payloads and the [reference results](../methodology/weather.md#reference-window).
A failed group leaves the others running but blocks the national report.

For a transient failure, choose **Re-run failed jobs** within the retention period.
Each group uses the run ID and attempt of the inventory job. A retry replaces only the
retried group's artifact for that inventory. A full rerun creates a new inventory and
separate group artifacts. If an upstream file has changed or any required artifact has
expired, start a new run instead.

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
from dataviz.pipelines.weather.alignment import offsets, rainfall

folder = Path(".local/alignment")
for hourly in sorted(folder.glob("H_*_previous-2020-2024.csv.gz")):
    print(hourly.name, offsets(hourly, folder / "synop_2024.csv.gz"))
for code, ids in {"29": ["29075001", "29216001"], "973": ["97307001", "97308001"]}.items():
    suffix = f"{code}_previous-2020-2024.csv.gz"
    print(rainfall(folder / f"H_{suffix}", folder / f"MN_{suffix}", ids))
PY
```

Each temperature row gives the station, WMO code, month, offset, sample count and exact
matches. Each rainfall row gives the station, wet hours, interval-end and interval-start
matches, number of 0.1 mm discrepancies and largest absolute interval-end difference.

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
