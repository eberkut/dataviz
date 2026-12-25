# Refresh supermarket prices

[Refresh prices](../../.github/workflows/refresh-prices.yml) requests both FranceAgriMer RNM
markets on Thursdays at 06:17 UTC. The job compares all survey weeks since January 2021 with
the selected edition, including revisions to earlier years. It can upload a candidate for
review. It cannot select the files or deploy the site.

For a delayed survey or an outage, retry **Actions → Refresh prices → Run workflow** on
`main`. If a scheduled run is missing, check the last run and the workflow’s enabled state.
Get approval before re-enabling it.

## Obtain a candidate

Start at the repository root with the [contributor tools](../../CONTRIBUTING.md#local-preview).
Choose one source and an empty or new directory under `.local/candidate/`.

- **Actions.** Confirm the job succeeded on the reviewed `main` revision. Download
  `prices-candidate` within seven days. Extract only `prices.json` and `manifest.json` into
  `.local/candidate/prices/`. A run with no changes to the selected quotes has no artifact.
- **RNM.** For a fresh backfill, run the following command. For a SOCKS proxy, add
  `--with 'httpx2[socks]'` immediately after `uv run` for this invocation.

```bash
uv run python -m dataviz refresh prices --output .local/candidate/prices
```

## Review the comparison

Treat downloaded files as untrusted. Recheck the candidate against the current selection.

```bash
uv run python -m dataviz validate --candidate .local/candidate/prices
```

For an Actions artifact, compare the `previous` and `candidate` manifest digests with the run
summary. Stop if either differs. Check the survey dates, file sizes and source hashes before
accepting any changes.

Validation and promotion compare the local [transform](../../src/dataviz/pipelines/prices/source.py)
with the candidate’s `pipeline.sha256`. If `pipeline.commit` is set, that revision must also be
available locally and contain the same transform. A local refresh leaves the commit empty when
the transform differs from `HEAD`. The selected edition keeps its original provenance.

The [validator](../../src/dataviz/pipelines/prices/snapshot.py) checks for consecutive Thursdays
from 7 January 2021, both markets’ export windows and the exact series list. The Monday after the
last survey week can fall one day after the UTC retrieval date to allow for local time in France.
An earlier retrieval date, a shorter history, fewer than ten pairs in a series or a drop of more
than 10% in its paired coverage blocks selection.

| Result | What to check |
| --- | --- |
| `changed` is false | Keep the current edition. A new date with no quotes does not trigger an upload. |
| `pendingMarkets` has entries | Compare `latestObservation` for each market with the publisher’s weekly forms. One market can lag even when the other has new quotes. |
| `decliningOrigins` has entries | In the affected series, compare `latest52` with `previous52` for France and imports separately. Check `lastQuote` and the lowest count in any rolling year (`minimum52`). |
| `series` shows revisions | Check `revisedRows` and the June counts before and after the change. The report lists at most 20 revised rows. Compare the full files if there are more. |
| Validation fails | Keep the current edition. Check the RNM export format, date range and coverage against the [price method](../methodology/prices.md). |

`coverageWindows` gives the edition and inclusive dates for each count. `previous52` ends at the
last week of the approved edition. `latest52` ends at the last week of the candidate. Both count up
to 52 weeks. Consecutive weekly editions share 51 weeks, so the difference measures the change
since approval. For example, the window ending 17 December 2026 starts on 25 December 2025.
The next window runs from 1 January through 24 December 2026.

An origin can lose quotes even when the pair count stays the same. A count of one means that
losing one more observation could leave a 52-week window empty. RNM can then omit the label as the
weekly backfill shifts. Inspect the affected export and check for label changes. Keep the approved
edition if a full export omits a required label. Only the oldest window may extend before 2021 and
omit labels. When a new export window opens, check the oldest weeks against the approved file.
For example, the loose courgette series in 2026-W51 has only import prices for 7 and 14 January
2021 (€2.31/kg and €3.57/kg). Losing either quote would leave the pair count unchanged.

Check any `above100EUR` count against the original quotes. A price above €100/kg prompts
review without blocking the candidate.

The report’s `analyticalSha256` covers the method version and dated quotes by series, including
weeks with only one origin. Retrieval dates, changes to unselected rows and weeks without quotes
leave it unchanged. The manifest’s `sha256` identifies the exact price file used in shared links.
The `previous` and `candidate` digests identify the two manifests, including file provenance.

## Select a reviewed candidate

Promotion replaces the local price files. Obtain approval for the comparison before you run it. Set
`PREVIOUS` and `CANDIDATE` to the reviewed SHA-256 values from the `previous` and `candidate`
fields. Do not regenerate those values during selection.

```bash
uv run python -m dataviz promote --candidate .local/candidate/prices --previous "$PREVIOUS" --digest "$CANDIDATE"
```

A digest mismatch requires a new comparison and review. For `Updated local selection`, inspect
`data/prices/prices.json`, `data/prices/manifest.json` and the prices entry in
`data/snapshots.json` together. Check the June comparison in the production build against the
candidate report. Follow the [publication runbook](publication.md#select-a-reviewed-candidate)
for review and deployment.

## Interrupted local promotion

Follow [recovery for an interrupted promotion](publication.md#interrupted-local-promotion)
with the three files above. Verify `datasets.prices.edition` in `web/.prepared/build.json`
against the last reviewed price manifest before retrying.
