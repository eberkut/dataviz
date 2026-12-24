# Publishing and recovering the site

Start at the repository root with the [contributor tools](../../CONTRIBUTING.md) installed. Use a
clean checkout of the reviewed revision. Keep a record of the last verified deployment SHA and the
dataset editions in its `build.json`.

Refresh, deployment and live verification run only on `main` in `eberkut/dataviz`. A fork can run
the local checks without contacting the publisher or deploying to the original site.

## Refresh prices without publishing

[Refresh prices](../../.github/workflows/refresh-prices.yml) requests both
FranceAgriMer RNM markets on Thursdays at 06:17 UTC. Use **Actions → Refresh prices → Run workflow**
on `main` to retry a delayed survey or backfill after an outage. The job can read the repository and
upload a candidate. It cannot change the approved edition or deploy. To reproduce the backfill
locally, use an empty output directory.

```bash
uv run python -m dataviz refresh prices --output .local/candidate/prices
```

For a SOCKS proxy, add `--with 'httpx2[socks]'` immediately after `uv run` in the refresh command.
This adds the optional transport for that invocation. Offline builds and tests do not need it.

If the scheduled job found changes, you can use its **prices-candidate** artifact instead. Check the
run’s `main` revision and download the artifact within seven days. Extract only `prices.json` and
`manifest.json` into an empty `.local/candidate/prices/`. Treat the contents as untrusted data. Run
the comparison again locally.

```bash
uv run python -m dataviz validate --candidate .local/candidate/prices
```

### Review the comparison

If you downloaded an artifact, first compare the `previous` and `candidate` digests with the run
summary. Stop if either differs.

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

Before accepting changes, check the survey period, pair counts, prices above €100/kg, file size and
source hashes. If a scheduled run is missing, check the last run and the workflow’s enabled state in
Actions. Get approval before re-enabling it.

## Select a reviewed candidate

Promotion replaces the local price files. Obtain approval for the comparison before you run it. Set
`PREVIOUS` and `CANDIDATE` to the reviewed SHA-256 values from the `previous` and `candidate`
fields. Do not regenerate those values during selection.

```bash
uv run python -m dataviz promote --candidate .local/candidate/prices --previous "$PREVIOUS" --digest "$CANDIDATE"
```

A digest mismatch requires a new comparison and review. Inspect the changes to
`data/prices/prices.json`, `data/prices/manifest.json` and `data/snapshots.json` together. Build
from the selected files with no RNM requests.

```bash
uv run python -m dataviz prepare --profile production --manifest data/snapshots.json
npm --prefix web run build
uv run python -m dataviz check-site
npm --prefix web run test:e2e
```

Run the [full checks](../../CONTRIBUTING.md#checks) and inspect the rendered results. Keep the three
matching files in one reviewed signed change. Get explicit authorization for staging, committing,
pushing and any PR or merge. Verify signatures and the remote revision. Never include the candidate
directory or downloaded archives.

## Refresh weather observations

Follow the [weather runbook](weather.md) to review the annual candidate, verify its
source hashes and station coverage, and select the approved edition. The active manifest
identifies the annual files needed to reconstruct the station grids. Keep new annual files,
the manifest and the updated selection together in the same change.

## Verify the coding-agent edition

Follow the [reproduction procedure](../methodology/waiting.md#reproduce-the-edition) when
reviewing a source or calculation change. Before accepting a new edition, check the source
licenses, file digests, cohort counts and worked examples. Review the payload, supplement,
manifest and edition index together. Check that a link to the previous edition gives a
warning before showing the new defaults.

## Authorize deployment

[CI](../../.github/workflows/ci.yml) runs for main pushes, pull requests, weekly
checks and manual dispatch. The first push also makes scheduled workflows eligible to run.
Publication requires the repository variable `PAGES_ENABLED` to equal `true`. Only enable it after
approval for automatic publication on **every successful main push**, including merges and
documentation changes.

1. With settings approval, select **GitHub Actions** as the source in **Settings → Pages**.
2. Restrict the `github-pages` environment to the `main` branch.
3. Set the repository Actions variable `PAGES_ENABLED` to `true`.
4. To publish an existing approved main revision, manually run **CI** on `main` with `publish`
   selected.

Confirm that **Repository**, **Python**, **Frontend** and **Browsers (production)** passed
for the revision you intend to publish.

- A push to `main` runs Chromium on the production build. It skips **Dependencies** and
  **Lighthouse** and omits the fixture job.
- A manual publication also requires **Dependencies**, **Browsers (fixtures)** and
  **Lighthouse** to pass. Both browser jobs run Chromium, Firefox and WebKit.

After the browser tests, the production job runs `check-site --require-commit` and compares
the revision in `build.json` with the workflow SHA. For publication, Betterleaks scans the
complete output with redaction enabled and credential validation and analysis disabled. The
report stays outside the site. A finding blocks the upload.

The [Pages workflow](../../.github/workflows/pages.yml) deploys the tested `web/dist/` artifact
from **Browsers (production)** in the same run once all required jobs pass. The artifact
expires after one day. If it has expired, dispatch **CI** on the current `main` revision
with `publish` selected.

The
[deployment queue](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#example-queueing-multiple-pending-runs)
allows up to 100 pending runs. A slower check for an older revision cannot displace a newer queued
run. If the queue fills, check the latest main SHA and dispatch CI with publication selected after
the backlog clears. The deployment job rejects a superseded SHA before submitting the artifact to
Pages. A failure before submission leaves the previous site in place.

## Verify and recover

### Interrupted local promotion

1. Stop other writers and confirm that no promotion is running before treating the
   `.local/promotion.lock` directory as stale.
2. Preserve any unrelated changes. Compare the local price payload, manifest and active reference
   with the last reviewed set.
3. If the files are mixed, obtain approval to restore the matching payload, manifest and price
   reference from the same known-good revision. Preserve other entries in the shared index.
4. Run `uv run python -m dataviz prepare --profile production --manifest data/snapshots.json` and
   check `datasets.prices.edition` in `web/.prepared/build.json`. Stop if validation fails.
5. With authorization, remove only the empty stale directory using `rmdir .local/promotion.lock`. If
   it contains files, investigate before proceeding.
6. Repeat candidate validation and review before retrying promotion.

### Live verification

[Verify the live site](../../.github/workflows/verify-live.yml) runs after deployment, daily at
08:41 UTC and on manual dispatch while publication is enabled. It checks the production revision,
price edition and payload digest at `/dataviz/build.json` up to eight times, 15 seconds apart.
The Actions summary records the expected values and each attempt. A transfer failure means the
request failed. An invalid index means the response could not be read as a build record.
A deployment mismatch includes the observed profile, revision, edition and digest.

The Chromium smoke test compares the full build index and each download with the checkout. It
checks the `build-revision` metadata on the homepage and every active publication at their usual
URLs. Each page has up to 90 seconds to serve the expected revision. If the index matches but a page
still serves older HTML, compare the page revisions in the summary and retry after CDN propagation.
The summary counts errors from stale pages separately. A failed asset request on the expected
revision fails the test.

In Rewind, the probe calculates the passing counts at steps 25 and 26 from the selected
recordings. It advances the playhead and reveals the lost pass for Django #11276. Two shared links
check the same edition digest on the other experiments. In the eighth race, extending the deadline
from five to six extra minutes brings a passing answer into reach. In Still Running?, changing
the remaining time from ten to thirty minutes removes the clear advantage of waiting. This edition
has no freshness deadline.

For Dehors quand même, the probe checks the weather manifest and the digest of the
La Rochelle grid. It recalculates the January counts from the downloaded readings for
10:00 and 10:06 and checks the effect of moving the departure. It opens the comparison
with Paris–Montsouris at the selected manifest revision and checks the shared sample,
both totals, the overlap in dates and the overlap in departure times. It also checks
the opening figures on the homepage.

For prices, the test checks the June counts before and after the format change. It checks fruit and
vegetables separately. Each market needs at least one price from a survey week whose Thursday was
less than 21 days ago. The chart shows a warning for the selected product's market if it fails that
check. Review the run summary and any failure diagnostics within three days. The probe tests one
browser session. It collects no visitor traffic data.

- For a stale revision, compare the last successful deployment with current main and the observed
  build index. Retry the probe after CDN propagation before replacing data.
- For an old survey, investigate refresh failures and pending reviews. Rebuilding the same data does
  not advance its date.
- For a confirmed regression, preserve the failing SHA, edition and diagnostic evidence. With
  approval, restore the affected publication’s payload, manifest and entry in `data/snapshots.json`
  from the same known-good revision. For Dehors quand même, restore any missing annual files
  referenced by the weather manifest. For Are We There Yet?, restore `data/waiting/sensitivity.json`
  from that revision too. Production preparation checks its digest against the index and its
  `editionSha256` against the payload. Preserve unrelated entries. Revert any incompatible code in
  the same recovery change.
- Repeat the production checks and obtain approval for a new signed change through the same
  deployment path. Verify the new SHA and restored edition on the live site. Record the recovery
  outcome. Never force-push or depend on an expired artifact.
