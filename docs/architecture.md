# Site architecture

A publication has a stable project ID, a public route and an independently versioned dataset.
The [route registry](../web/src/lib/projects.json) defines the collection and the pages for each
project. The [edition index](../data/snapshots.json) selects the data. A build assembles every
active publication into one static site under `/dataviz/`.

## Edition selection

Each [pipeline](../src/dataviz/pipelines/) interprets its own sources, validates a
[contract](../schemas/) and records provenance in a manifest. The index identifies that manifest
by path and SHA-256. A digest detects a mismatch. A reviewer still needs to check coverage,
historical revisions and the effect on published results.

Refresh jobs produce candidates outside the active files. For pipelines with a promotion command,
[shared storage](../src/dataviz/storage.py) provides a lock and atomic replacement of individual
files. The full sequence can still be interrupted. Loaders reject mixed editions. See
[publication and recovery](runbooks/publication.md) for the review and recovery procedures.

## Static delivery

The [catalog](../src/dataviz/catalog.py) maps each ID to a loader that returns an edition label,
validated JSON bytes and any associated files. The [CLI](../src/dataviz/__main__.py) resolves
all datasets before writing `web/.prepared/<id>.json` and writes `build.json` last. If a loader
rejects an edition, preparation stops before any file changes. After an interrupted write,
rerun preparation before building.

The fixture profile can substitute smaller inputs and displays a demo banner. Production requires
the selected IDs to match the loaders. Both profiles work offline. The build index records the
profile, Git revision, edition labels and SHA-256 digests. The
[download route](../web/src/pages/%5Bdataset%5D.json.ts) serves each dataset at
`<id>-<sha256>.json`. A new edition changes only the affected download URLs.

Astro renders the initial comparison from prepared data. The interactive page embeds the same
data with [Snapshot](../web/src/components/Snapshot.astro). Browser controls update the chart
and accessible values without requesting a new page. Large supplementary assets can load on
demand. A build never fetches raw observations or recordings from a publisher.

The [history helper](../web/src/lib/navigation.ts) combines successive slider updates into one
URL change. It saves the last value before a new navigation and cancels pending writes on Back
or Forward. A section link keeps the current query, including any slider change still waiting
to be written. If the browser limits history writes, the chart updates immediately and the
helper retries for a limited time.

Each publication defines its own URL parameters and standalone SVG. The
[download functions](../web/src/lib/download.ts) share the displayed selection and render the
SVG to a canvas for PNG downloads. The [shared handler](../web/src/lib/view-tools.ts) discards
a pending download when the reader changes the selection or requests another export. Each
publication supplies its own labels and filename. The English pages also share the
[controls](../web/src/components/ViewTools.astro).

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
[publication tests](../tests/integration/test_publication.py) add a small graph of modules to
two built pages. They check the compressed size for each page and verify that a missing import
fails the build check.

The limit is 300,000 bytes for the homepage and 500,000 for each other page. JavaScript must stay
below 150,000 bytes per route. The check uses gzip sizes except for WOFF2 fonts and the already
compressed opening station grid. It counts every referenced font, including subsets a browser might
skip. The [cold-load tests](../web/tests/performance.spec.ts) also measure the resources Chromium
requests.

## Publication-specific data paths

### Weekly prices

The [price parser](../src/dataviz/pipelines/prices/source.py) decodes RNM surveys and pairs quotes
by week. The [snapshot](../src/dataviz/pipelines/prices/snapshot.py) checks series, survey windows
and coverage. The analytical digest identifies changes to usable observations. A shared product
link identifies the exact file, even when only provenance changed. A catalogue link such as
`?marche=9` opens September in the current edition. See the [refresh rules](runbooks/prices.md).

The [model](../web/src/projects/prices/model.ts) compares integer cents per kilogram with a premium.
Astro renders the opening [calendars](../web/src/projects/prices/calendar.ts) and all annual and
monthly counts. The browser draws the remaining calendars when the reader first opens the annual
catalogue. Both use the same weekly paths and price comparisons. The
[paired view](../web/src/projects/prices/paired.ts) aligns both formats on common weeks. Only an
explicit week selection pins a date in the URL and [export](../web/src/projects/prices/export.ts).
Check [individual quotes](../tests/unit/test_prices.py),
[refresh behavior](../tests/integration/test_price_refresh.py) and
[browser calculations](../web/src/projects/prices/model.test.ts) together.

### Recorded decisions

[Reproduction](runbooks/waiting.md) reads six pinned Parquet files. The
[analysis](../src/dataviz/pipelines/waiting/analysis.py) reduces them to grade changes, selected
race outcomes and aggregate comparisons of waiting and restarting. The
[contract](../schemas/waiting.json) restricts which fields can reach the site.
[Rewind](../web/src/projects/waiting/rewind.ts) clips the timeline until the reader reveals the
finish. The underlying results are already public in the page.

The guide loads no trial data. Each experiment embeds the same
[edition](../data/waiting/manifest.json) and a [supplement](../data/waiting/sensitivity.json) with
blind selection rates and task-weighted estimates. Preparation checks the supplement against the
edition digest. The [experiment layout](../web/src/projects/waiting/Experiment.astro) supplies
navigation, an edition identifier and download links. Each experiment owns its controls, URL
parameters and chart.

### Station observations

The [weather snapshot](../src/dataviz/pipelines/weather/snapshot.py) stores one gzip file
per calendar year. The [manifest](../schemas/weather.json) records each file’s size and digest,
the time grid and the expected digest of each browser file. The loader reads the years in
parallel streams, one site at a time in site ID order. Geographic groups identify the source
archives and retain their coverage and exclusion counts.

During preparation, the [weather loader](../src/dataviz/pipelines/weather/assets.py) uses each
validated grid to produce both the compressed site file and a bit per local day in the directory.
A set bit means all 90 intervals from 09:00 to 18:00 are present. The map can check a custom period
or intersect two sites’ complete days without fetching their observations.

The [page](../web/src/pages/dehors-quand-meme.astro) renders the opening result in HTML.
The browser verifies the selected grid before calculating departures. Opening the finder
loads the map and local search indexes. The page rejects a directory built from a different
manifest, even if the opening grid is unchanged. A shared station link needs the directory
but does not start a commune search. The publication check compares all these files with
the prepared data and verifies the opening station against the directory.

### Material footprints

Both profiles use the full [Eurostat extract](../data/materials/README.md). The
[annual refresh](runbooks/materials.md) compares individual cells in two tables, including revisions
to earlier years. The [loader](../src/dataviz/pipelines/materials/snapshot.py) checks the selected
file against its manifest. The [web schema](../web/src/projects/materials/schema.ts) checks the
arithmetic and common cutoff again before Astro renders the opening comparison.

The [materials model](../web/src/projects/materials/model.ts) ranks final uses within an ore
and year for both the page and the export. It keeps published totals separate from their
components. Country comparisons use all metal ores and share one scale across years.

### Manufacturing supply chains

The [FIGARO pipeline](../src/dataviz/pipelines/figaro/source.py) solves the accounts before
publication. Both profiles use the same [fixed edition](../data/figaro/README.md). The
[page](../web/src/pages/the-second-label.astro) embeds only the 27 opening vehicle accounts.
The snapshot digest identifies the full download. The publication check derives the opening
from that download and compares it with the embedded accounts.

The [browser](../web/src/projects/figaro/interactive.ts) fetches the complete edition when a reader
first changes year or industry, compares industries or opens a link that needs it. It verifies the
response bytes against the digest before parsing. If the download fails, the page identifies the
last verified industry and year, keeps country comparisons available and offers a retry.

## Adding a publication

Once you have [compared prototypes and chosen a design](design.md#developing-a-publication),
use the working comparison to define the data structure. Identify which selections a shared
link must restore and which values the initial HTML, accessible description and export will need.

Choose one lowercase ID for the pipeline, dataset and site. The ID stays stable if the title or
public slug changes. The collection builds and deploys together. Each publication owns its source
rules, calculation, visual design and refresh schedule.

1. Put acquisition and validation in `src/dataviz/pipelines/<id>/`. Define the contract in
   `schemas/<id>.json`. Record provenance and reuse terms in `data/<id>/README.md`. Reuse the
   selected edition for fixtures if it is small. Otherwise, add a representative subset to
   `tests/fixtures/`. Reproduce one result in Python and TypeScript. Document the calculation and
   its limits in `docs/methodology/<id>.md` and link it from the root README.
2. Register a loader in [the catalog](../src/dataviz/catalog.py). Verify the selected manifest and
   all files it identifies in production. Preserve other entries in the active index when promoting
   an edition. Use [shared storage](../src/dataviz/storage.py) for path checks, digests and
   replacement. If a publisher supplies updates, give acquisition its own job that produces a review
   candidate.
3. Add the slug, language, title, question, image, preview and fixture notice to the
   [route registry](../web/src/lib/projects.json). Put the model, controls, styles and teaser in
   `web/src/projects/<id>/`. The [homepage](../web/src/pages/index.astro) loads `Teaser.astro` for
   each active ID in registry order. Include
   [ProjectLinks](../web/src/components/ProjectLinks.astro) in the teaser so readers can open the
   story or go straight to its sources. The registry also drives the sitemap, downloads, cold-load
   tests and Lighthouse URLs.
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
