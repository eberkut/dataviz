# Reproduce The Last Byte

Start at the repository root with the [contributor tools](../../CONTRIBUTING.md#local-preview)
and all dependency groups installed. Use the revision that selected the edition. The October
2026 edition is fixed. Site builds read local files and there is no scheduled refresh.

## Verify the inputs

The [hardware catalogue](../../data/bytes/hardware.json) contains 19 devices and the page
or table for each source. Review the product variant, native capacity, maximum speed and
units against those references. In particular, check the LTO-8 full-height rate, the
LTO-10 media codes and the Exos M outer-track rate. Check LTO-5 data tracks against IBM
announcement 112-163, page 6. The catalogue records the access date separately from the
network observation period. Keep manufacturer documents out of the site.

If you have the original twelve country summaries, set `ARCHIVE` to their directory and
skip the fetch. Otherwise choose a new directory outside Git. The command downloads the
[Measurement Lab monthly files](https://www.measurementlab.net/data/stats/) as
`2025-11.parquet` through `2026-10.parquet`.

```bash
ARCHIVE="$HOME/dataviz-archives/bytes-2026-10"
uv run --locked python -m dataviz.pipelines.bytes fetch --archive "$ARCHIVE"
```

The [source pins](../../src/dataviz/pipelines/bytes/snapshot.py) bind each filename to its
UTC month, byte count and SHA-256. The files have no month column. The twelve files total
707,919 bytes. To check the combined digest, concatenate the original bytes in ascending
month order with no separators.

```bash
cat "$ARCHIVE"/2025-{11,12}.parquet "$ARCHIVE"/2026-{01..10}.parquet | sha256sum
```

Expect `9523e2b2fe9708d8bf9e78a27eb857c47ddcf1a78354f266a73f299bfe104354`.
After a failed fetch, keep any partial archive separate. Retry with a fresh directory.
If a publisher replaced a file, recover the original by filename and digest from a retained
archive. A revised source needs its own review before changing any pins.

## Replay offline

Choose two unused directories under `.local/candidate/`. Replay verifies each local file
before reading it with DuckDB. Each run prints the payload digest and writes a payload
and manifest without changing the selection.

```bash
OUTPUT=.local/candidate/bytes-2026-10
uv run --locked --offline python -m dataviz.pipelines.bytes replay \
  --archive "$ARCHIVE" --output "$OUTPUT"
uv run --locked --offline python -m dataviz.pipelines.bytes replay \
  --archive "$ARCHIVE" --output "$OUTPUT-repeat"
cmp "$OUTPUT/bytes.json" "$OUTPUT-repeat/bytes.json"
cmp "$OUTPUT/manifest.json" "$OUTPUT-repeat/manifest.json"
```

Expect identical digests and both comparisons to exit successfully without output.
For an already selected edition, compare the candidate with the reviewed files too.

```bash
cmp data/bytes/bytes.json "$OUTPUT/bytes.json"
cmp data/bytes/manifest.json "$OUTPUT/manifest.json"
```

A difference in the manifest alone can indicate revised catalogue references. Compare
the catalogue digest and each source URL, size and digest. Stop if the results differ
from a replay of the same inputs and revision.

## Review a candidate

1. Check 246 source codes, 2,858 present months across all codes and 1,255,279,868 tests.
   Missing months must remain null. Investigate duplicate codes, invalid values and type
   changes in the original monthly files.
2. Recalculate the [coverage table](../methodology/bytes.md#compare-monthly-observations)
   with all three monthly minimums. Replay rejects a change in ordering or the 20% test
   after rounding for any pair in the widest eligible panel.
3. Check all 19 device entries against the reviewed catalogue. Reproduce the
   [worked examples](../methodology/bytes.md), including the exact race tie, the IBM 3592
   reversal and both same-length and same-track-count tape comparisons.
4. Review the comparison before selecting any candidate. For changed inputs, record the
   revised provenance and review the edition identifier, schema, examples and tests together.

There is no promotion command. After approval, follow
[Select a reviewed candidate](publication.md#select-a-reviewed-candidate). Keep
`data/bytes/bytes.json`, `data/bytes/manifest.json`, the matching `hardware.json` and
the `bytes` entry in `data/snapshots.json` together. The index pins the manifest SHA-256.
The manifest pins both the payload and the hardware catalogue. Recover the whole set
from the same reviewed revision if selection is interrupted.

Run the [checks](../../CONTRIBUTING.md#checks) for both profiles. Confirm that the index
and all four experiments offer the same download, that the two views of Same bytes share
the correct selection and that Making room opens the selected cartridges in Reading
everything. Verify the mode, units, edition and assumptions on exported stills.
