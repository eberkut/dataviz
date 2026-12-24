# Site architecture

The [route registry](../web/src/lib/projects.json) determines which publications appear on the
site. The [edition index](../data/snapshots.json) determines which data each one uses. Python
prepares the selected editions before Astro builds the pages. A refresh produces a candidate
for review and leaves the published site unchanged.

## From survey to chart

The [price pipeline](../src/dataviz/pipelines/prices/source.py) requests weekly FranceAgriMer RNM
exports only during refresh. It decodes SYLK records and pairs quotes according to the
[price method](methodology/prices.md). For the week of 15 June 2023 the loose quotes become the
integer pair `[229, 227]`. The chart compares the two-cent difference directly with a premium in
cents per kilogram.

## Edition selection

The [snapshot code](../src/dataviz/pipelines/prices/snapshot.py) checks the
[JSON contract](../schemas/prices.json), Thursday calendar, exact series list, source windows and
paired counts. A row in each series corresponds to the same position in the week array. Within each
pair, France comes first. Either quote can be null.

Refresh writes a candidate under `.local/candidate/`. The comparison separates pending market
updates from revisions, reports changes to June counts and flags prices above €100/kg. A calendar
extension with only missing observations does not trigger a new edition. A shorter history, fewer
than ten pairs for any production series or a drop above 10% in its paired coverage blocks
selection. The final survey week must have ended by the retrieval date. The validator allows the
Monday cutoff to fall one day after the UTC retrieval date to account for local time in France.

The comparison reports an `analyticalSha256` for each edition. It covers the method version and
dated prices by series, including weeks with only one quoted origin. Retrieval dates, changes to
unselected rows in the source exports and weeks without any quotes leave this digest unchanged.
Shared links still identify the exact price file. Promotion checks the two reviewed manifest
digests, which also cover the provenance of each file.

The [active index](../data/snapshots.json) stores the SHA-256 digest of the
[price manifest](../data/prices/manifest.json). The manifest records the data file's digest, units,
edition and coverage. It also records the parser's digest and the Git revision at generation time.
The revision is null if the checkout has no commits. Review all three files together. A checksum can
detect a mismatch but cannot tell you whether the source data is correct.

Promotion locks out other local promotions, rechecks both reviewed digests and replaces the payload,
manifest and index in order. If a write raises an exception, the command tries to restore the
previous files. A crash can interrupt the sequence. Readers reject mixed files. Check for an ongoing
writer before recovering the matching set and clearing a stale lock, as described in the
[runbook](runbooks/publication.md#verify-and-recover).

## Replay a recorded decision

[Are We There Yet?](../web/src/pages/are-we-there-yet.astro) uses a fixed edition. Only
[reproduction](methodology/waiting.md#reproduce-the-edition) needs access to the six Parquet
files. The [analysis](../src/dataviz/pipelines/waiting/analysis.py) reduces them to changes
in patch grades, selected race outcomes and aggregate comparisons of waiting and restarting.
[The contract](../schemas/waiting.json) restricts the fields that can reach the site.

Both build profiles load the same small [edition](../data/waiting/manifest.json). For instance, the
second mini-SWE-agent example stores `[71, 23, 31]`. The run ends at step 71. Its patch first passes
at step 23 and loses that pass at step 31. [Rewind](../web/src/projects/waiting/rewind.ts) clips the
timeline at the chosen step until the reader reveals the finish. The recording is public and present
in the page. The reveal controls presentation only.

The guide loads no trial data in the browser. Each experiment embeds the same 63,700-byte
edition and a [supplement](../data/waiting/sensitivity.json) with blind selection rates and
task-weighted estimates. Preparation checks the supplement against the edition digest and
writes it to `web/.prepared/waiting.supplement.json`. The build index records both digests.
The production check compares both embedded datasets and both downloads with the selected files.
The guide, race and restart pages link to the supplement as **Alternative estimates**.
Rewind needs only **Core results**.

The [experiment layout](../web/src/projects/waiting/Experiment.astro) supplies navigation, an
edition identifier and the download links. Each experiment owns its controls, URL parameters and
chart. The publications use the same [navigation](../web/src/lib/navigation.ts) and
[image and sharing functions](../web/src/lib/download.ts).

## Station observations

The [weather snapshot](../src/dataviz/pipelines/weather/snapshot.py) stores one gzip file
per calendar year. The [manifest](../schemas/weather.json) records each file’s size and digest,
the time grid and the expected digest of each browser file. The loader reads the years in
parallel streams, one site at a time in site ID order. Geographic groups identify the source
archives and retain their coverage and exclusion counts.

During preparation, the [weather loader](../src/dataviz/pipelines/weather/assets.py) makes
one compressed file per dated site and a directory with one bit per local day. A set bit
means all 90 intervals from 09:00 to 18:00 are present. The map can check a custom period
or intersect two sites’ complete days without fetching their observations.

The [page](../web/src/pages/dehors-quand-meme.astro) renders the opening result in HTML.
The browser verifies the selected grid before calculating departures. Opening the finder
loads the map and local search indexes. The page rejects a directory built from a different
manifest, even if the opening grid is unchanged. A shared station link needs the directory
but does not start a commune search. The publication check compares all these files with
the prepared data and verifies the opening station against the directory.

## Static delivery

The [catalog](../src/dataviz/catalog.py) maps each project ID to a loader. A loader returns an
edition label, validated JSON bytes and any associated files. The [CLI](../src/dataviz/__main__.py)
resolves every dataset before writing `web/.prepared/<id>.json` and writes `build.json` last. If a
loader rejects an edition, preparation stops before any file changes. After an interrupted write,
rerun preparation before building.

The fixture profile reads the [June example](../tests/fixtures/prices.json) and displays a banner.
Production requires the selected IDs to match the loaders. Both profiles work offline.
The build index records the profile, Git revision and each dataset's edition and SHA-256 digest.
The [download route](../web/src/pages/%5Bdataset%5D.json.ts) serves the same bytes at
`<id>-<sha256>.json`. A new edition changes only the affected download URL.

Astro renders the [registered routes](../web/src/lib/projects.json) and a complete
[comparison](../web/src/pages/a-prix-mur.astro) under `/dataviz/`. The
[schema](../web/src/projects/prices/schema.ts) validates the data at build time. Astro generates the
[calendar geometry](../web/src/projects/prices/calendar.ts) with D3. The
[model](../web/src/projects/prices/model.ts) computes the answer at build time and in the browser.
The [browser controls](../web/src/projects/prices/interactive.ts) read the embedded edition. The
calendar, weekly detail and tables share the same selection. Links preserve the comparison,
selected week and product sort order, along with the edition and data digest. If the date falls
outside the selected month or edition, the page explains the fallback and offers a corrected link.

The weekly panel initially shows the first comparable Thursday, or the first available date if no
prices can be compared. Only an explicit selection pins a date on the calendar and adds it to the
link and downloads. The [paired view](../web/src/projects/prices/paired.ts) aligns the two formats
by survey week. Its scale includes both sets of gaps and stays centred on zero as the premium moves.

Moving the slider reuses the calendar paths and weekly controls. Only weeks that cross the threshold
need a new status. The [history helper](../web/src/lib/navigation.ts) combines successive slider
updates into one URL change. It saves the last value before a new navigation and cancels pending
writes on Back or Forward. If the browser limits history writes, the chart updates immediately and
the helper retries for a limited time. The share button always uses the displayed selection.

The [exporter](../web/src/projects/prices/export.ts) draws a standalone SVG with the calendar,
result, legend and source details. Selecting a week adds its prices to the image. For PNG downloads,
the browser renders the same SVG to a canvas.

The [publication check](../src/dataviz/publication.py) reloads the selected editions from the
checkout. It compares the complete build index, each download and the data embedded by
[Snapshot.astro](../web/src/components/Snapshot.astro). It checks the HTML revision, routes, links,
assets and transfer budgets. The [boundary tests](../tests/integration/test_publication.py)
introduce unrelated files, change built pages and corrupt a second download. Only the verified
static tree can enter the [Pages job](../.github/workflows/pages.yml).

### Shared assets and transfer limits

For each route, `check-site` follows stylesheet URLs and [module imports](../web/imports.mjs) from
the generated HTML. It counts a shared file once per route, even when two scripts import it. It
rejects missing files, unreferenced output and computed import paths. It counts lazy imports with
literal paths in the script budget. The
[multi-publication test](../tests/integration/test_publication.py) builds an English index and
experiment in a temporary directory, checks script sizes and removes the shared navigation module to
verify that the check fails.

The limit is 300,000 bytes for the homepage and 500,000 for each other page. JavaScript must stay
below 150,000 bytes per route. The check uses gzip sizes except for WOFF2 fonts and the already
compressed opening station grid. It counts every referenced font, including subsets a browser might
skip. The [cold-load tests](../web/tests/performance.spec.ts) also measure the resources Chromium
requests.

## Adding a publication

Start with [Designing a publication](design.md). Try the central comparison with real
observations before choosing a data structure. Identify which selections a shared link must
restore and which values the initial HTML, accessible description and export will need.

Choose one lowercase ID for the pipeline, dataset and site. The ID stays stable if the title or
public slug changes. The collection builds and deploys together. Each publication owns its source
rules, calculation, visual design and refresh schedule.

1. Put acquisition and validation in `src/dataviz/pipelines/<id>/`. Define the contract in
   `schemas/<id>.json`. Record provenance and reuse terms in `data/<id>/README.md`. Add a small
   example to `tests/fixtures/` and reproduce one result in Python and TypeScript. Document the
   calculation and its limits in `docs/methodology/<id>.md` and link it from the root README.
2. Register a loader in [the catalog](../src/dataviz/catalog.py). Verify the selected manifest and
   `data/<id>/<id>.json` in production. Preserve other entries in the active index when promoting an
   edition. Use [shared storage](../src/dataviz/storage.py) for path checks, digests and
   replacement. If a publisher supplies updates, give acquisition its own job that produces a review
   candidate.
3. Add the slug, language, title, question, image, preview and fixture notice to the
   [route registry](../web/src/lib/projects.json). Put the model, controls, styles and teaser in
   `web/src/projects/<id>/`. The [homepage](../web/src/pages/index.astro) loads `Teaser.astro`
   for each active ID in registry order. The registry also drives the sitemap, footer, downloads,
   cold-load tests and Lighthouse URLs.
4. Compose `web/src/pages/<slug>.astro` with [Page](../web/src/layouts/Page.astro) and Snapshot.
   Use [the URL helper](../web/src/lib/registry.ts) for internal links. Render the initial answer
   from the same model the browser uses. Include a download link and a `#sources` section. Keep
   visitor text in the page language. Review the shared navigation and credits in that language.
5. Test the direct URL, static answer, shared state, accessible values and export. Add a worked
   example to the [live checks](../web/tests/smoke.spec.ts). Build both profiles with publisher
   access disabled. Verify that changing one selection leaves the other datasets unchanged.

### Pages within a publication

Use a single lowercase slug ending in `/` and set `experiments` to an empty list for a standalone
page. For a publication with several experiments, list each path relative to the project slug,
including the trailing slash. The index links to the experiments and owns the `#sources` section.
Each experiment embeds the approved snapshot and links to the same fingerprinted download. The
index contains no copy of that snapshot. The registry maps each page to its project and rejects
duplicate routes, empty segments and path traversal.

The shared layout uses `lang` (`en` or `fr`) for navigation, credits and example notices. Set
the language on the teaser too. Provide a 1200 × 630 PNG under `web/public/previews/` and
describe it in `previewAlt` in the same language. Scope project styles to
`html[data-project="<id>"]`. Override the palette, `--body-font` and `--display-font` there.

If a publication uses a supplement, return its validated bytes in `Dataset.supplement`.
The build records `supplementSha256` and serves the file at `<id>-<supplementSha256>.json`.
Link to it from each page that uses those results.
