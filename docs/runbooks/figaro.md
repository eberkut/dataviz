# Reproduce The Second Label

The 2026 FIGARO edition is fixed. Builds read the [selected accounts](../../data/figaro/README.md)
offline. To check a published comparison, start with the
[worked examples](../methodology/figaro.md). To reconstruct the accounts, install the
[contributor tools](../../CONTRIBUTING.md#local-preview) and run the commands below from the
repository root.

## Obtain the two inputs

If you have the archived `bulk.gz` and `metadata.htm`, set `ARCHIVE` to their directory and
skip the download. Otherwise use a new directory. Keep both files together outside Git.

```bash
ARCHIVE=.local/archives/figaro-2026
uv run --locked python -m dataviz.pipelines.figaro fetch --archive "$ARCHIVE"
```

The download checks both responses against the pinned sizes and SHA-256 digests in the
[manifest](../../data/figaro/manifest.json). Eurostat can replace either response at the
same URL. If a link fails or the bytes differ, recover both original files by name and
digest from a retained archive. Preserve the compressed file exactly as received. If
either original is lost, the published accounts remain usable but a full replay needs
the missing input.

## Replay offline

Choose a new directory under `.local/candidate/`. With the locked environment installed,
run the following command.

```bash
OPENBLAS_NUM_THREADS=3 uv run --locked --offline python -m dataviz.pipelines.figaro replay \
  --archive "$ARCHIVE" --output .local/candidate/figaro-2026
```

Replay verifies the selected files and both inputs, checks the 2022–2024 table and solves
all 729 accounts. It compares every origin, direct contribution, tax adjustment and output
with the selected edition before writing `figaro.json` and `manifest.json`. Expect a zero
exit status and `maxDifference` at most `1e-8` in the respective units. Numerical libraries
can differ in the last digits, so the reported payload `sha256` can differ even on success.
Leave the selection unchanged.

If verification fails, check the two hashes and the [direction of the vehicle flows][method].
Compare the raw Austria column with the worked account. Check the units, industry codes,
zero-output columns and signed taxes before investigating numerical differences.

```bash
sha256sum "$ARCHIVE/bulk.gz" "$ARCHIVE/metadata.htm"
```

## Review a later release or recover a selection

There is no scheduled refresh or promotion command. A new release needs a separately
reviewed change. Check the [release metadata][metadata] and [reuse terms][reuse]. Eurostat
revises at least the two years preceding each new reference year. Rebuild all years from
one release and compare overlapping observations. Review coverage, source digests, the
schema, signed contributions, changes in rankings and the examples before selecting files.

For recovery, set `REVISION` to the verified Git revision. Extract its selection into
a new directory for inspection. These commands need `jq` and `tar`.

```bash
RECOVERY=$(mktemp -d)
git archive "$REVISION" data/figaro/figaro.json data/figaro/manifest.json data/snapshots.json \
  | tar -x -C "$RECOVERY"
jq '.active.figaro' "$RECOVERY/data/snapshots.json"
jq '.sha256' "$RECOVERY/data/figaro/manifest.json"
sha256sum "$RECOVERY/data/figaro/manifest.json" "$RECOVERY/data/figaro/figaro.json"
```

With approval, restore the payload, manifest and only the `active.figaro` entry from that
revision. Preserve other selections and any unrelated local work. For a new edition, keep
the same three files together with the reviewed source and validation changes. Check the
manifest digest against the index and the payload digest against the manifest.

```bash
sha256sum data/figaro/manifest.json data/figaro/figaro.json
uv run python -m dataviz prepare --profile production --manifest data/snapshots.json
```

Run the [full checks](../../CONTRIBUTING.md#checks) and follow the
[publication runbook](publication.md#select-a-reviewed-candidate) for approval and deployment.

[method]: ../methodology/figaro.md#reconstruct-an-account
[metadata]: https://ec.europa.eu/eurostat/cache/metadata/en/naio_10_fcp_esms.htm
[reuse]: ../../data/figaro/README.md#source-and-reuse
