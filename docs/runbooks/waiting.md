# Reproduce coding-agent results

The December 2026 edition uses six pinned Parquet files. Both site builds use the selected
results and need no connection to the dataset hosts. Run the full analysis when reviewing the
sources, calculations or a proposed change to the edition.

## Reproduce the edition

Start at the repository root with the [contributor tools](../../CONTRIBUTING.md#local-preview).
The first run downloads about 296 MB to `.local/waiting/`. A complete cache works offline.

```bash
uv run python -m dataviz waiting
```

The [reproduction command](../../src/dataviz/pipelines/waiting/reproduce.py) checks the size and
SHA-256 of each file before DuckDB reads selected columns. If a cache entry fails verification,
move the named file out of that directory and rerun the command. Keep the recordings out of Git.

The command checks the [published results](../../data/waiting/waiting.json) and
[sensitivity calculations](../../data/waiting/sensitivity.json) byte for byte. Only when both
match does it write `waiting.json` and `manifest.json` to `.local/candidate/waiting/`. An old
candidate can survive a failed run. Check the exit status before inspecting those files.

Compare the candidate manifest with the [selected manifest](../../data/waiting/manifest.json).
Only the retrieval times may differ. The reproduction uses local file modification times for
`retrievedAt`. To check the same condition as the workflow, run the following command.

```bash
jq -e --slurp 'map(del(.sources[].retrievedAt)) | .[0] == .[1]' \
  data/waiting/manifest.json .local/candidate/waiting/manifest.json
```

Expect `true`. Investigate any discrepancy before changing the reference files.

## Verify in Actions

With authorization, run [Reproduce coding-agent results](../../.github/workflows/refresh-agents.yml)
on `main` with edition `2026-12`. The job verifies the selected edition, runs the reproduction
in a clean environment and compares manifests. Compare the result digest in the job summary with
`output.sha256` in the selected manifest. The job neither publishes nor retains the downloads.

## Review a new edition

The command only verifies the selected edition. A new edition requires a separate reviewed change.

1. Check both [source revisions and reuse terms](../../data/waiting/README.md).
2. Report how many rows, groups and tasks each [selection rule](../methodology/waiting.md) retains.
   Identify tasks shared across editions and any changes to the illustrated examples.
3. Compare rates at matched settings. Explain changes to weighting or interval construction
   before interpreting differences.
4. Record file sizes and digests for the edition and its supplement. Review the manifest,
   payload, supplement and [edition index](../../data/snapshots.json) together.
5. Run the [checks](../../CONTRIBUTING.md#checks). Check that a link to the previous edition
   shows a warning before presenting the new defaults.
6. Follow the [publication runbook](publication.md#select-a-reviewed-candidate) for approval
   and deployment.
