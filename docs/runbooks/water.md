# Reproduce À contre-courant

The edition covers 2020 only. Both build profiles use the same
[local data](../../data/water/README.md). Install the
[contributor tools](../../CONTRIBUTING.md#local-preview) and run these commands from the repository
root. Keep the workbook outside the repository.

## Obtain the workbook

If you have the original `data.xlsx`, set `ARCHIVE` to its directory and skip the download.
Otherwise choose a new directory and fetch the detailed workbook from France Stratégie.

```bash
ARCHIVE="$HOME/dataviz-archives/water-2020"
uv run --locked python -m dataviz.pipelines.water fetch --archive "$ARCHIVE"
sha256sum "$ARCHIVE/data.xlsx"
```

Check the digest against the [manifest](../../data/water/manifest.json). If the link fails or
the bytes differ, look for the original workbook on the [study page][study] or in a retained
archive. Save it as `data.xlsx` without opening and resaving it. If no matching copy remains,
the local JSON still supports the [worked examples](../methodology/water.md). A complete
replay requires the original bytes.

## Replay offline

Choose a new directory under `.local/candidate/`.

```bash
OUTPUT=.local/candidate/water-2020
uv run --locked --offline python -m dataviz.pipelines.water replay \
  --archive "$ARCHIVE" --output "$OUTPUT"
cmp data/water/water.json "$OUTPUT/water.json"
cmp data/water/manifest.json "$OUTPUT/manifest.json"
```

Replay verifies the workbook size and digest before reading any XML. It checks the sheet names,
units and 2020 headers, joins the sheets by columns A–C and checks column D against the nearest
hundredth of a million m³ with a tolerance of `5e-14` million m³. Only an exact match to the
selected payload produces a candidate. Expect the payload SHA-256 and no output from either
`cmp` command.

Check 3,084 paired records across 40 basins. Only energy is absent, in 23 basins. The 257
reported series each cover twelve months. Metropolitan July totals are 3,221.30 million m³
withdrawn and 1,467.84 million m³ consumed.

Keep the [supporting tables][graphics] separate. For the Île-de-France rivers, Carte 3 gives
sector withdrawals totalling 1,565.5 million m³ and Cartes 6 and 7 give 1,565 million m³.
The monthly workbook gives 1,556.10 million m³. The difference exceeds rounding of the seven
sector totals. Its cause is unknown. Use the detailed workbook throughout to preserve the
monthly accounts.

## Review a correction or recover the edition

There is no scheduled refresh or automatic promotion. For a corrected workbook, keep the
current selection and review its replacement separately. Check the [reuse terms][reuse],
source digest, headers, units, basin names, gaps and precision before updating the
[pipeline](../../src/dataviz/pipelines/water/). Compare every changed pair and recalculate
the examples. A changed input cannot pass as a replay of the current selection.

For recovery, set `REVISION` to the verified Git revision and inspect its three files together.

```bash
RECOVERY=$(mktemp -d)
git archive "$REVISION" data/water/water.json data/water/manifest.json data/snapshots.json \
  | tar -x -C "$RECOVERY"
jq '.active.water' "$RECOVERY/data/snapshots.json"
jq '.sha256' "$RECOVERY/data/water/manifest.json"
sha256sum "$RECOVERY/data/water/manifest.json" "$RECOVERY/data/water/water.json"
```

Match the manifest digest to the index and the payload digest to the manifest. With approval,
restore the two water files and only the `active.water` entry. Preserve unrelated changes.
Verify the selection and run the [full checks](../../CONTRIBUTING.md#checks).

```bash
uv run --locked pytest -q tests/integration/test_water.py
uv run python -m dataviz prepare --profile production --manifest data/snapshots.json
```

Follow the [publication runbook](publication.md) for review and deployment.

[study]: https://www.strategie-plan.gouv.fr/publications/demande-eau-prospective-territorialisee-lhorizon-2050
[graphics]: https://www.strategie-plan.gouv.fr/files/files/Publications/2025/2025-01-21%20-%20Eau/FS-2025-Donn%C3%A9es%20graphiques.xlsx
[reuse]: ../../data/water/README.md#source-and-reuse
