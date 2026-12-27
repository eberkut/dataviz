# Publishing and recovering the site

Start at the repository root with the [contributor tools](../../CONTRIBUTING.md) installed. Use a
clean checkout of the reviewed revision. Keep a record of the last verified deployment SHA and the
dataset editions in its `build.json`.

The refresh, deployment and live verification jobs run only on `main` in `eberkut/dataviz`. A fork
can build and test the site locally without contacting the data publishers.

## Refresh prices without publishing

Use the [price runbook](prices.md) for the weekly RNM backfill, historical corrections and
market delays. The scheduled job can upload a candidate. It cannot change the approved edition.

## Refresh weather observations

Use the [weather runbook](weather.md) for the inventory check, annual comparison and station
coverage review. Keep the annual files, manifest and active selection together.

## Refresh material footprints

Use the [Eurostat runbook](materials.md) for the December comparison or a historical revision.
Check the latest common year across both tables before selecting the edition.

## Refresh port traffic

Follow the [port runbook](ports.md) once all four quarters are available. Review reporting
coverage and changes to earlier years before selecting a candidate.

## Verify the manufacturing accounts

Use the [FIGARO runbook](figaro.md) to replay the fixed edition from its two archived inputs.
Review a new release separately because Eurostat can revise earlier years.

## Verify the water accounts

Follow the [water runbook](water.md) to reproduce the 2020 simulation from France Stratégie's
detailed workbook. Review any source correction separately. This edition has no scheduled refresh.

## Verify the coding-agent edition

Use the [reproduction runbook](waiting.md) to compare a clean analysis of the pinned recordings
with the selected edition and its supplement. This edition has no scheduled refresh.

## Verify The Last Byte

Use the [reproduction runbook](bytes.md) to replay the twelve M-Lab monthly summaries
with the reviewed hardware catalogue. This edition has no scheduled refresh.

## Select a reviewed candidate

Follow the relevant runbook above. Get approval for the comparison before replacing selected
files locally. Keep the payload, manifest, any associated files and the entry in
[the edition index](../../data/snapshots.json) in one signed change. Keep raw downloads,
candidate directories and workflow diagnostics out of Git.

Run the [full checks](../../CONTRIBUTING.md#checks) and inspect the production build. Obtain
authorization before staging, committing, pushing, opening a pull request or merging. Verify
the signatures and the remote revision before deployment.

## Authorize deployment

[CI](../../.github/workflows/ci.yml) publishes only when the repository variable `PAGES_ENABLED`
equals `true`. Get approval for automatic publication on **every successful push to main**,
including merges and documentation changes, before enabling it.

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

A crash between file replacements can leave an inconsistent edition. Preparation rejects a
payload, manifest and index that disagree. All promotion commands share the same lock.

1. Stop other writers and confirm that no promotion is running before treating
   `.local/promotion.lock` as stale.
2. Compare the affected files and index entry with the last reviewed set.
3. If the files are mixed, obtain approval to restore them from the same known-good revision.
   Preserve unrelated changes, including other entries in the index.
4. Run `uv run python -m dataviz prepare --profile production --manifest data/snapshots.json`.
   Confirm the edition and dataset digest in `web/.prepared/build.json`. Stop if validation fails.
5. With authorization, remove only the empty stale directory using `rmdir .local/promotion.lock`.
   If it contains files, investigate before proceeding.
6. Repeat candidate validation and review before retrying promotion.

### Live verification

[Verify the live site](../../.github/workflows/verify-live.yml) runs after deployment, daily at
08:41 UTC and on manual dispatch while publication is enabled. It checks the production revision,
price edition and payload digest at `/dataviz/build.json` up to eight times, 15 seconds apart.
The Actions summary records the expected values and each attempt. A transfer failure means the
request failed. An invalid index means the response could not be read as a build record.
A deployment mismatch includes the observed profile, revision, edition and digest.

The [Chromium smoke test](../../web/tests/smoke.spec.ts) compares the full build index and each
download with the checkout. It checks the `build-revision` metadata at the canonical URL of the
homepage, each publication and every experiment. It checks shared links separately. Each visit
allows up to 90 seconds for the expected revision to appear. If the index matches but a page still
serves older HTML, compare the page revisions in the summary and retry after CDN propagation.
The summary counts errors from stale pages separately. A failed asset request on the expected
revision fails the test.

For The Last Byte, the probe checks all four experiment digests. It adds an eleventh request
to reverse the winner and compares the October download medians for France and the United
Kingdom with the payload. It checks that a 1 Gbps link removes the crossing, that two tapes
cannot hold a 400 GB job and that the same dimensions can hold another 12 TB.

In Rewind, the probe calculates the passing counts at steps 25 and 26 from the selected
recordings. It advances the playhead and reveals the lost pass for Django #11276. Two shared links
check the same edition digest on the other experiments. In the eighth race, extending the deadline
from five to six extra minutes brings a passing answer into reach. In Still Running?, changing
the remaining time from ten to thirty minutes removes the clear advantage of waiting. This edition
has no freshness deadline.

For À contre-courant, the probe checks the edition digest and recalculates litres consumed
per 100 litres withdrawn across metropolitan France. It checks July, then switches to January.

For The Second Label, the probe opens Estonia’s electronics account, checks the edition
digest and compares the contributions from China and Finland with the full download.
It switches to the value breakdown and checks the producer’s direct contribution.

For Running Empty, the probe opens the shared 2025 view of Spain. It calculates the sample
and both directional shares from quarterly counts, then checks the result with equal weights
and with traffic pooled across ports.

For What We Unearth, the probe ranks final uses for all metal ores, copper, iron and tin.
It checks the leading use, its share, the construction figures and the national totals for France
against the downloaded data. It compares the data digest with the checkout.
The warning appears on 15 December UTC three years after the latest complete common year.
For example, the 2024 edition reaches that deadline on 15 December 2027. Downloading unchanged
tables leaves the deadline intact. Check both tables before replacing the edition.

For Dehors quand même, the probe checks the weather manifest and the digest of the
La Rochelle grid. It recalculates the January counts from the downloaded readings for
10:00 and 10:06 and checks the effect of moving the departure. It opens the comparison
with Paris–Montsouris at the selected manifest revision and checks the shared sample,
both totals, the overlap in dates and the overlap in departure times. It also checks
the opening figures on the homepage.

For prices, the test checks the June counts before and after the format change. It checks fruit and
vegetables separately. Each market needs at least one price from a survey week whose Thursday was
less than 21 days ago. The chart shows a warning for the selected product's market if it fails that
check.

Review the run summary and download `live-diagnostics` within three days of a failure. The probe
tests a browser session and collects no visitor traffic data.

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
