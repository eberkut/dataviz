# Contributing to dataviz

## Local preview

Use Git, [Python](.python-version), [Node.js](web/.node-version) with npm and
[uv](https://docs.astral.sh/uv/). The runtime files specify the supported Python and Node.js
versions. Use the uv version in [`tool.uv.required-version`](pyproject.toml).

Install the locked dependencies from the repository root.

```bash
uv sync --locked --all-groups
npm --prefix web ci
```

Prepare the bundled examples and start Astro. Both commands work offline after installation.

```bash
uv run python -m dataviz prepare --profile fixtures
npm --prefix web run dev
```

Open [the local collection](http://localhost:4321/dataviz/). A banner identifies each example. Try
the [June price comparison](docs/methodology/prices.md#reproduce-the-june-example) to check the
controls against known results. In [Rewind](http://localhost:4321/dataviz/are-we-there-yet/rewind/),
choose **Show the finish** at step 25. Django #11276 passes at that step and fails at step 31. Stop
the development server before building.

The small [coding-agent edition](docs/methodology/waiting.md) is bundled in full. Only its
reproduction command downloads the original recordings. The
[weather example](http://localhost:4321/dataviz/dehors-quand-meme/) uses six sites in Brittany. At
Lanvéoc the January example should give 90, 103 and 121 days. The production profile opens at La
Rochelle and includes commune search. Neither profile needs the
[weather refresh](docs/runbooks/weather.md) to build.

## Test prerequisites

For browsers, install Playwright's matching binaries once. On Linux, provide the
[required system libraries](https://playwright.dev/docs/browsers#install-system-dependencies) first.

```bash
web/node_modules/.bin/playwright install chromium firefox webkit
```

For the hooks, put
[Betterleaks 2.0.3](https://github.com/betterleaks/betterleaks/releases/tag/v2.0.3) on your PATH.
Workflow tests use Bash, jq, cut and sha256sum. For workflow and Dependabot checks, install
[Arbitre 3.1.0](https://github.com/jdx/arbitre/releases/tag/v3.1.0).

For a new publication, [sketch the comparison](docs/design.md) before
[adding the route and dataset](docs/architecture.md#adding-a-publication).
Keep source rules and calculations in the project directory. Put a reusable behavior in a shared
module when you can test it independently of the dataset.

## Checks

Run the unit tests while editing a calculation. Both commands work offline after installation,
before you prepare a dataset.

```bash
uv run pytest -q tests/unit
npm --prefix web run test
```

| Layer | What it checks |
| --- | --- |
| [Python unit tests](tests/unit/) | Check parsers and calculations with small, controlled inputs. |
| [Vitest](web/vitest.config.ts) | Check navigation, the route registry, chart geometry and the calculations behind each view. |
| [Integration tests](tests/integration/) | Run the CLI, simulate RNM responses, verify independent editions, interrupt file replacements, check the docs and workflow scripts, and build Astro in temporary directories. |
| [Playwright](web/tests/) | Use the built site in Chromium, Firefox and WebKit. Compare the displayed counts with the data, follow shared links and inspect SVG contents and PNG pixels. |

Run all layers for changes to shared code, lockfiles, data formats, workflows or publication. Only
the dependency audits and a fresh RNM download require external services once the tools and browsers
are installed.

### Python and documentation

For prose changes, run the two rumdl commands and the documentation tests. The full pytest run
includes unit and integration tests. It requires the web dependencies and checks statement and
branch coverage across the Python package, including CLI subprocesses. Both must reach 100%.

Ruff starts with all stable rules. Keep exceptions narrow and explain them in
[pyproject.toml](pyproject.toml). Review newly enabled rules when upgrading Ruff.

```bash
uv lock --check
uv run ruff check src tests
uv run ruff format --check src tests
uv run ty check --error-on-warning
uv run rumdl check README.md AGENTS.md CONTRIBUTING.md docs data
uv run rumdl fmt --check README.md AGENTS.md CONTRIBUTING.md docs data
uv run pytest -q tests/integration/test_documentation.py
uv run pytest --cov=dataviz --cov-branch --cov-report=term-missing
```

Inspect coverage of missing observations, ties and malformed exports. Keep the
[price method](docs/methodology/prices.md), schema and Python and TypeScript examples consistent.
For performance work, run the separate offline benchmark with
`uv run pytest tests/benchmarks --benchmark-enable --benchmark-only`.

Replaying cached recordings uses only local files. Downloads use the system proxy settings.
For a SOCKS proxy, use the
[optional transport](docs/runbooks/publication.md#refresh-prices-without-publishing)
when downloading source files.

### Interface and data

Vitest requires 100% statement, branch, function and line coverage for the modules listed above. The
Astro build reads the prepared dataset. Playwright checks the browser controls and chart downloads
separately. It starts a preview server on port 4321.

```bash
uv run python -m dataviz prepare --profile fixtures
npm --prefix web run check
npm --prefix web run lint
npm --prefix web run format:check
npm --prefix web run build
npm --prefix web run test:e2e
```

Select a week and compare the calendar, weekly table, downloads and shared link. Check that the
monthly bars follow the matching rule and that the product table uses
[each product's own weeks](docs/methodology/prices.md#compare-months-and-products).
For visible changes, [review the rendered page](#visual-and-editorial-review) before accepting
new screenshot baselines in the pinned Chromium environment.

To compare the fixture with the reviewed screenshots on Ubuntu 24.04, run the focused check after
building the example.

```bash
SCREENSHOTS=1 npm --prefix web run test:e2e -- --project=chromium -g 'fixture layout'
```

For the full selected edition, repeat the build and browser checks. The production guard rejects
example data and unexpected output. [Lighthouse](web/lighthouserc.cjs) measures the homepage
and each active publication and experiment three times. It warns if a page’s median performance
score falls below 90 or its median cumulative layout shift exceeds 0.1. A single run with an
accessibility score below 95 or a console error fails the check.

```bash
uv run python -m dataviz prepare --profile production --manifest data/snapshots.json
npm --prefix web run build
uv run python -m dataviz check-site
npm --prefix web run test:e2e
npm --prefix web run lighthouse
```

For manual inspection, start `npm --prefix web run preview` and open the affected page from
[the local collection](http://localhost:4321/dataviz/). Check direct navigation and the
missing-page response when changing routes.

### Visual and editorial review

Use the steps that apply to the change. Start at the sketch for a new publication. For a
label change, check the affected views at phone and desktop sizes and any exports that use
the label. See [the design guide](docs/design.md) for examples.

1. **Try the idea.** State a question in the reader’s words. Work through one ordinary case
   and one that could change the conclusion. Compare sketches using the same data. Keep the
   one that makes the important difference easiest to see and explain why.
2. **Try the prototype.** Open it at phone and desktop widths before reading the instructions.
   Describe what draws your eye, what you expect to be able to change and where you expect
   the answer to appear. Try a case beyond the default. If someone else can try it, give them
   the question without naming the controls. For example, “If you waited two more minutes
   after the first answer, would you have a passing answer in the chess example?” Observe
   what they try and how they interpret the result.
   [GOV.UK](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing)
   gives examples of how to prepare tasks.
3. **Inspect the built page.** Compare the opening and changed states side by side. Check labels,
   spacing, number legibility and the relationship between the result and its evidence. Read the
   entire production page, including its credits and downloads. Open expandable sections together.
   Try touch, keyboard focus, enlarged text and reduced motion. Check the accessible reading order
   and the result after a change. Distinguish an accessibility tree inspection from a screen-reader
   test. Try missing data or a boundary value. Check what remains usable if scripts fail. Follow a
   shortcut and stop at the last input. Check that the result, sample and any recovery action are
   visible there. Try two similar-looking states with different meanings. Check what changed in the
   scale, dates or population. Reload a shared link, use Back and Forward, then inspect the export
   at full size and phone width.
4. **After an authorized deployment**,
   [verify the deployed edition](docs/runbooks/publication.md#live-verification). Repeat the
   comparison on the public URL and check the shared view and download there.

In the change description, note the most consequential observation and how you checked it.
For example, “At 320 px the percentage ticks wrapped onto three lines. After the change, each
tick fits on one line at normal and enlarged text sizes.” A screenshot comparison can detect
a change to the layout. Inspect the reference image itself before deciding to keep it.

### Automation and dependencies

Changes to `main` require an up-to-date pull request. No approving review is required.
When adding or renaming a check, confirm its name on the pull request and update the
[required checks](https://github.com/eberkut/dataviz/rules) before merging.

- **Repository** scans for secrets and checks workflows, formatting and lockfile consistency.
- **Python** and **Frontend** run type checks and tests.
- **Dependencies** audits the locked Python and npm packages.
- **Browsers (fixtures)** builds the example and compares screenshots.
- **Browsers (production)** builds the selected edition and verifies the site.
- **Lighthouse** builds the selected edition independently of the browser tests. See the job
  summary for scores by page or download `lighthouse-reports` for the HTML reports.

On pull requests, both browser jobs run Playwright in Chromium, Firefox and WebKit. A failure in
one profile leaves the other running. Look for traces and screenshots in
`browser-diagnostics-<profile>`. Changes limited to `docs/` and root Markdown files still trigger
both builds and the production site check. The jobs skip browser installation, Playwright tests
and Lighthouse measurements.

Weekly and manual runs exercise both profiles in full. After a merge, CI checks the merged revision
and [publishes the tested production build](docs/runbooks/publication.md#authorize-deployment).

[Dependabot](.github/dependabot.yml) checks uv, npm, GitHub Actions and pre-commit weekly. Version
updates have a seven-day cooldown. Minor and patch updates are grouped by ecosystem. All hooks are
local, so review their dependencies in the project manifests and the Betterleaks version in CI.
When updating uv, change `tool.uv.required-version` and the Linux archive checksum in
[setup](.github/actions/setup/action.yml) together.

[Python](.python-version) tracks a minor series and [Node.js](web/.node-version) tracks a major
series. For a new Python series, update `requires-python` and ty's target in
[pyproject.toml](pyproject.toml) together. For a new Node.js major, update `web/.node-version`,
`@types/node` and the npm lockfile in the same pull request. Dependabot handles minor and patch
updates to `@types/node`.

Run `uv run pre-commit run --all-files` on a checkout of tracked files to check secrets, Python and
Markdown. The [CI workflow](.github/workflows/ci.yml) uses the
[Betterleaks action](https://github.com/dortort/betterleaks-action) on the clean checkout and
skips only the duplicate secret scan in pre-commit. Both scans disable credential validation and
analysis. Run the workflow lint checks locally without GitHub API access.

```bash
arbitre --no-online --strict-exit
```

Review triggers, token permissions, artifact contents and failure paths for
workflow changes. Keep actions pinned to reviewed commits and verify all registry URLs and integrity
hashes in lockfile changes. The SVG optimizer overrides in [package.json](web/package.json) select
patched selector libraries. Recheck their necessity when updating Astro.

For audits, export the locked dependencies into a temporary file outside the source tree.

```bash
requirements=$(mktemp)
uv export --locked --all-groups --no-emit-project --format requirements-txt -o "$requirements" >/dev/null
uv run pip-audit --no-deps --disable-pip -r "$requirements"
npm --prefix web audit --audit-level=high
```

## Documentation ownership

Write technical documentation in English and visitor copy in each publication’s language.
Keep reusable design advice in [Designing a publication](docs/design.md).

Give each published story one short paragraph in the [collection overview](README.md). Link to the
live page, its method and the data credits. Keep worked examples with the calculation and its limits
in the [methodology guides](docs/methodology/). Check examples against the bundled fixtures. Record
source attribution and reuse terms [with the data](data/). Update the
[architecture guide](docs/architecture.md) when a data contract or shared component changes. Keep
approval, recovery and deployment steps in the [runbook](docs/runbooks/publication.md).

## Review

For a bug report, include the route, edition, browser, steps to reproduce, expected result and
actual result. Remove identifying details from examples and screenshots. Report vulnerabilities
through GitHub's private reporting channel. Pull request creation is limited to collaborators.

Use signed [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with one purpose
per change. Describe the affected calculation or visitor behavior, data differences, checks and
limitations. Update the relevant guide and include reviewed screenshots for visible changes.
Keep raw downloads, traces and local configuration out of changes. Follow the
[publication runbook](docs/runbooks/publication.md) before selecting data or authorizing a
deployment.
