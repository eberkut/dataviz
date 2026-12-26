# Refresh port traffic

Start at the repository root with the [contributor tools](../../CONTRIBUTING.md#local-preview).
Use fresh directories for each download and candidate. Keep both outside Git. To check a
published result without downloading anything, follow the [worked examples](../methodology/ports.md)
with the [selected data](../../data/ports/README.md).

## Reproduce the selected edition

Use the checkout that selected the edition. For 2017–2025, the
[manifest](../../data/ports/manifest.json) lists five compressed tables and five English
label files. If you have those original responses, set `ARCHIVE` to their directory and
skip the download. Otherwise fetch a new copy from Eurostat.

```bash
ARCHIVE=.local/archives/ports-2025
uv run --locked python -m dataviz.pipelines.ports fetch --through 2025 --archive "$ARCHIVE"
```

Replay checks the SHA-256 of each response as received, including compression, before
parsing. It then compares the data and source evidence with the selected edition.

```bash
uv run --locked --offline python -m dataviz.pipelines.ports replay \
  --archive "$ARCHIVE" --output .local/candidate/ports-replay
cmp data/ports/ports.json .local/candidate/ports-replay/ports.json
```

Expect `changed` to be false and `cmp` to print nothing. The candidate manifest may record
a different source revision. If a URL changes or a digest differs, recover the original
responses by filename and digest from a retained archive. Eurostat revises tables in place.
If the original bytes are unavailable, the selected download still supports the published
calculations. Treat fresh inputs as a new candidate and review any URL change in the
[source list](../../src/dataviz/pipelines/ports/source.py) before fetching again.

## Obtain a candidate

Run the annual comparison when Eurostat has published all four quarters and the reporting
countries have supplied their data. Check the [maritime metadata][metadata] for delays,
revisions and changes of reporting boundaries. Give `through` the last complete calendar
year. Use the current cutoff for a historical correction.

- **Actions.** With approval, dispatch [Refresh port traffic][workflow] on `main`.
  Confirm the revision and read the comparison in the job summary. If the data changed,
  download `ports-candidate` within seven days. Extract only `ports.json` and `manifest.json`
  into `.local/candidate/ports/`. The workflow leaves the selected edition untouched.
- **Local.** Set `THROUGH` to the cutoff and `ARCHIVE` to a new directory. This command
  retains the raw responses for later verification.

```bash
uv run --locked python -m dataviz.pipelines.ports refresh \
  --through "$THROUGH" --archive "$ARCHIVE" --output .local/candidate/ports
```

## Review the comparison

Validate against the current selection. For a candidate from Actions, the checkout needs
the recorded transform revision. Check that the manifest digests `previous` and `expected`
match the job summary. Stop on any mismatch.

```bash
uv run --locked python -m dataviz.pipelines.ports validate --candidate .local/candidate/ports
```

If `changed` is false, keep the current edition. A new source digest or retrieval date alone
does not change the published data. Otherwise check the following evidence.

| Report | What to check |
| --- | --- |
| `changedSources` | Compare the affected tables and labels with the archived responses. Preserve a matching set of raw files for replay. |
| `addedPortYears`, `revisedPortYears` | Compare the quarterly counts, including corrections to earlier years. Recalculate annual shares. |
| `entered`, `left` | Compare the last year of each edition at the 100,000 TEU minimum (`floor`). This sample includes all reporting areas except the port held out for review. Check whether traffic or reporting coverage changed. |
| `renamed` | Verify each reporting code against Eurostat's definition. Keep merged groups separate from predecessor codes. |
| `previousExcluded`, `excluded` | Investigate changes in missing, flagged or inconsistent records and zero annual traffic. Review the latest year's coverage by country even if the comparison passes. |

Validation rejects loss of a previously accepted port-year. It also checks each new year
for countries that stopped reporting since the previous year, allowing for the end of UK
reporting in 2019. Check for late submissions or revisions. If a source definition changed,
review the extraction rule and tests before generating a new candidate. Keep the existing
edition until resolved.

Recheck HaminaKotka against [Statistics Finland](../methodology/ports.md#coverage-and-exclusions).
Recalculate the opening sample, Spain's weighting comparison and the fixed panel. Extending
the period can change the panel's entire history even when no quarterly count was revised.

## Select a reviewed candidate

After approval, set `PREVIOUS` and `EXPECTED` to the reviewed manifest digests. If either
has changed, repeat the comparison before proceeding.

```bash
uv run --locked python -m dataviz.pipelines.ports promote --candidate .local/candidate/ports \
  --previous "$PREVIOUS" --expected "$EXPECTED"
```

Review `data/ports/ports.json`, `data/ports/manifest.json` and the `ports` entry in
`data/snapshots.json` together. Update the source dates, worked examples and any affected
page copy, previews or tests. Run the [checks](../../CONTRIBUTING.md#checks) and inspect
both weightings, year changes, shared links and exports.

Follow the [publication runbook](publication.md) for deployment and live verification.
For an [interrupted promotion](publication.md#interrupted-local-promotion), restore the
three files together while preserving unrelated index entries.

[metadata]: https://ec.europa.eu/eurostat/cache/metadata/en/mar_esms.htm
[workflow]: ../../.github/workflows/refresh-ports.yml
