# Refresh material footprints

[Refresh material footprints](../../.github/workflows/refresh-materials.yml) compares both Eurostat
tables with the [selected edition](../../data/materials/README.md) on 8 December at 07:37 UTC.
The workflow can upload a candidate for review. It cannot change the active files or publish.
For a late release or historical correction, run it manually on `main`. If a scheduled run is
missing, check the last run and the workflow status. Get approval before re-enabling it.

## Obtain a candidate

Start at the repository root with the [contributor tools](../../CONTRIBUTING.md#local-preview).
Choose one source and a fresh directory under `.local/candidate/`.

- **Actions.** Confirm the run succeeded on the reviewed `main` revision. Download
  `materials-candidate` within seven days. Extract only `materials.json` and `manifest.json`
  to `.local/candidate/materials/`. A run with no changes to the selected cells has no artifact.
- **Eurostat.** To check the latest bulk tables directly, run the following command.

```bash
uv run --locked python -m dataviz.pipelines.materials refresh --output .local/candidate/materials
```

## Replay an archived edition

Use the repository revision that selected the archived download. Replay validates the candidate
against that checkout and rejects an earlier retrieval date or common year. A checkout with a
newer edition can therefore reject a faithful reproduction.

Save the two original responses as
`env_ac_rmefd.tsv.gz` and `env_ac_rme.tsv.gz` in the same folder outside Git. Set `ARCHIVE` to
that folder and `RETRIEVED` to their original UTC date in `YYYY-MM-DD` format. Compare the
SHA-256 digests of the **decompressed** tables with `tsvSha256` in the corresponding manifest.
Keep the matching manifest alongside the responses as a dated receipt.
Eurostat can revise an existing year at the same URL.

```bash
uv run --locked --offline python -m dataviz.pipelines.materials replay \
  --archive "$ARCHIVE" --retrieved "$RETRIEVED" --output .local/candidate/materials
```

Compare the candidate’s `materials.json` byte for byte with the selected file. Check both source
digests as well. The candidate manifest can differ in `pipeline.commit` when the same transform
appears in another commit. Do not promote a replay to replace a newer edition.

## Review the comparison

Treat downloaded files as untrusted. Recheck the candidate against the current selection.

```bash
uv run --locked python -m dataviz.pipelines.materials validate --candidate .local/candidate/materials
```

For an Actions artifact, compare both manifest digests, `previous` and `expected`, with the run
summary. Stop on any mismatch. If `changed` is false, keep the current files. A new retrieval
date or changes outside the selected series can alter a digest without changing a result.
The warning depends on the latest complete year shared by both tables. For a common year of
2024, it first appears on 15 December 2027 UTC. If the warning persists after a successful
check, look for a delayed release or a gap in either table. Repeat the check when the missing
figures become available.

The manifest records the SHA-256 digest of the
[transform](../../src/dataviz/pipelines/materials/source.py). The `pipeline.commit` field
is null when the transform has no matching version at `HEAD`.
Validation and promotion require the local transform to match the digest and any recorded
revision. If a candidate came from Actions, make sure that commit is available locally.

| Report | Review |
| --- | --- |
| `previousCoverage`, `coverage` | Compare the last year in each table, missing values and flags. The edition advances only when every selected input in both tables is present for the same year. Later partial years stay in the download. |
| `addedCells`, `revisedCells` | Check revisions to earlier years, including flags and newly filled gaps. The report shows at most 20 examples. Compare the full files if there are more. |
| `largeRevisions` | Verify changes of at least 25% of the absolute prior tonnage and any change from zero to a nonzero value. The [threshold](../../src/dataviz/pipelines/materials/snapshot.py) prompts review. It does not reject a revision. |

Check the leading final uses against the published totals for all metal ores and individual
ores. Recalculate the [worked examples](../methodology/materials.md#reproduce-the-eu-comparison)
before changing the [reference results](../../tests/integration/test_materials_refresh.py).
Review negative product values against the changes in inventories and valuables
(`RMC_P52_53`) in the source. Keep their signs.

If validation fails, keep the current edition. Check the source dimensions, units, codes and time
coverage. A missing series, duplicate key, unknown flag or loss of a previously available value
blocks the refresh. National estimates and totals across all products must be nonnegative. If a
[reconciliation check](../methodology/materials.md#check-the-download) fails, look for a
classification change, an omitted product or a revision published in only one table. When the
product file changes,
[recheck the mining example](../methodology/materials.md#why-mining-led-for-uranium-and-thorium-in-2020)
before restoring its annotation.

## Select the reviewed files

Get approval for the comparison. Set `PREVIOUS` and `EXPECTED` to the reviewed values of
`previous` and `expected`. A digest mismatch requires a fresh review.

```bash
uv run --locked python -m dataviz.pipelines.materials promote --candidate .local/candidate/materials \
  --previous "$PREVIOUS" --expected "$EXPECTED"
```

Check the worked examples in the [method](../methodology/materials.md) and the
[browser tests](../../web/tests/materials.spec.ts). A new common year changes the opening
selection. Keep the dated [social preview](../../web/public/previews/materials.png) and
[alternative text](../../web/src/lib/projects.json) consistent with each other and the data for
the year they show, including any historical revisions.

Review `data/materials/materials.json`, `data/materials/manifest.json` and the materials entry in
`data/snapshots.json` together. Update the retrieval date in the data credits. Run the
[checks](../../CONTRIBUTING.md#checks) and inspect both views, the year cutoff, flags, shared
links and downloads. Follow the [publication runbook](publication.md) for a signed change and
deployment verification. Keep raw tables and candidate folders out of Git.

For an [interrupted promotion](publication.md#interrupted-local-promotion), recover the three
files above together.
