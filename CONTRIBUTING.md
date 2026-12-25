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

Open [the local collection](http://localhost:4321/dataviz/). Expect a demo banner. Change a
control, share the view and reopen its link. For a numerical check, follow the
[June price example](docs/methodology/prices.md#reproduce-the-june-example). Stop the development
server before building or running browser tests.

The fixture profile uses a smaller price dataset and six weather sites in Brittany. Smaller editions
use the same files in both profiles. To check a national station search or an opening result that
depends on the full dataset, [build the production profile](#interface-and-data). Both profiles use
local files. A normal build never needs a source refresh.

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

## Checks

Choose checks by what changed. Run all layers for shared code, lockfiles, data contracts,
workflows and publication. After setup, local builds and tests run without publisher access.
Dependency audits and fresh downloads need a network connection.

| Change | Start with | Then check |
| --- | --- | --- |
| Documentation | [Markdown and links](#python-and-documentation) | Commands and worked examples against the selected edition |
| Parser or calculation | [Python unit tests](tests/unit/) or [Vitest](web/vitest.config.ts) | Missing values, ties, flags and rounding against the method |
| Data or build | [Integration tests](tests/integration/) | Both profiles and the production site check |
| Page or chart | [Interface and data](#interface-and-data) | [Visual and editorial review](#visual-and-editorial-review) |
| Automation or dependency | [Workflow lint and audits](#automation-and-dependencies) | Permissions, artifacts, failure paths and affected builds |

Use small local inputs for rules that can be tested in isolation, such as ranking or route
validation. Unit tests can run before data preparation. Reserve full builds for integration
tests that cross boundaries, such as checking a download against its selected edition.
Use Playwright for reader interactions and the [live smoke test](web/tests/smoke.spec.ts)
for deployment checks against the checkout.

```bash
uv run pytest -q tests/unit
npm --prefix web run test
```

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

The [offline benchmark](tests/benchmarks/) measures price processing. Run it separately when
changing that pipeline with `uv run pytest tests/benchmarks --benchmark-enable --benchmark-only`.

### Interface and data

Vitest requires 100% statement, branch, function and line coverage of the
[configured modules](web/vitest.config.ts). Playwright checks the built pages in Chromium,
Firefox and WebKit, including shared links, SVG contents and PNG pixels. Leave port 4321 free.

The [Chromium performance test](web/tests/performance.spec.ts) times 20 changes per interactive
page, from input to the second animation frame. Each value must follow the control’s step and
change its displayed readout. Compare the median and 95th percentile on the same machine and
build profile.

```bash
uv run python -m dataviz prepare --profile fixtures
npm --prefix web run check
npm --prefix web run lint
npm --prefix web run format:check
npm --prefix web run build
npm --prefix web run test:e2e
```

For a quick local check, run the affected spec in one browser. For example, after changing the price
calendar, run
`npm --prefix web run test:e2e -- --project=chromium tests/selection.spec.ts --trace=off`. Omit
`--trace=off` to keep a trace if the test fails.

On Ubuntu 24.04, compare the price fixture with its reviewed screenshots in the pinned Chromium
version. Inspect the reference and the new rendering before accepting a new baseline.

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

For a new publication, [compare prototypes](docs/design.md#developing-a-publication) before
[adding a route](docs/architecture.md#adding-a-publication). For an existing page, use the parts
of this review that apply to the change. A label change may only need a check of the affected
views and exports.

1. State the reader’s question. Try an ordinary case and one that changes the conclusion.
   Compare sketches with the same observations. Which difference is easiest to see in each?
2. Open the prototype at phone and desktop widths before reading the instructions. Identify what
   draws the eye, which controls look usable and where the result should appear. If a reader can try
   it, give them a
   [task](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing) without
   naming the controls. Record what they try separately from your own observations.
3. Compare the opening and changed states in the production build. Check the result against
   its evidence, including changes in scale, dates and population. Follow a shortcut. Can you see
   the answer, sample and any recovery action where you finish interacting?
4. Try touch, keyboard, enlarged text and reduced motion. Check focus, reading order and what
   assistive technology can learn after a change. Say whether you inspected the accessibility
   tree or used a screen reader. Open expandable sections together. Try a boundary value,
   missing data and a page load with scripts blocked.
5. Reload a shared link, then use Back and Forward. Read the credits. Inspect the export at
   full size and phone width. After an authorized deployment,
   [verify the same comparison on the live site](docs/runbooks/publication.md#live-verification).

For an independent review of a new publication, let the reviewer explore the production build
before explaining the intended finding. Ask them to describe the opening in their own words,
find a case of their own beyond any featured examples and explain how it fits the wider
pattern. Can they do this without being told which controls to use? What would they show
someone else? Which detail would they remember?

Then compare the page with an outstanding published graphic that tackles a similar question.
Point to a [design choice](docs/design.md#study-a-design-decision) that makes the reference
worth studying. How does each piece direct attention and reward a second look? Where, if
anywhere, does the new page fall short? What would you change? Does it let readers discover
anything they would miss in the other piece?

Report the most consequential observation and how you checked it. For example, “At 390 px the
year button moved when the introduction wrapped. Two taps at the same coordinates now move
back two years.”

### Automation and dependencies

Changes to `main` require an up-to-date pull request with passing checks. No approving review
is required. When adding or renaming a check, confirm its name on the pull request and update
the [required checks](https://github.com/eberkut/dataviz/rules) before merging.

The [CI workflow](.github/workflows/ci.yml) runs seven checks on pull requests.

| Check | What to inspect |
| --- | --- |
| Repository | Secret scan, workflow lint, lockfile consistency, Ruff and Markdown hooks |
| Python | Type checks, unit and integration tests, branch and statement coverage |
| Frontend | Unit coverage, Astro diagnostics, lint and formatting |
| Dependencies | Audit results for the locked Python and npm packages |
| Browsers (fixtures) | Cross-browser behavior and Chromium screenshot comparisons |
| Browsers (production) | Cross-browser behavior and verification of the full static site |
| Lighthouse | Per-page scores in the summary and HTML reports in `lighthouse-reports` |

Both browser jobs finish independently. Download `browser-diagnostics-<profile>` for failure
traces and screenshots.

For pull requests that change only `.md` files at the root or under `docs/`, Repository runs
in full and Python runs the documentation tests. The other five checks report the scope in
their job summaries and skip their usual work.

Weekly and manual runs exercise both profiles. On a push to `main`, CI runs the repository,
Python and frontend checks and tests production in Chromium. It skips the dependency audit
and Lighthouse. Only the [publication workflow](docs/runbooks/publication.md#authorize-deployment)
can deploy the verified artifact.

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
uv run --only-group audit pip-audit --no-deps --disable-pip -r "$requirements"
npm --prefix web audit --audit-level=high
```

## Documentation ownership

Write technical documentation in English and visitor copy in each publication’s language.
Keep reusable design advice in [Designing a publication](docs/design.md).

Give each publication one short paragraph in the [collection overview](README.md). Link to the live
page, its method and the data credits. Keep worked examples with the calculation and its limits in
the [methodology guides](docs/methodology/). Check examples against the edition they describe.
Record source attribution and reuse terms [with the data](data/). Update the
[architecture guide](docs/architecture.md) when a data contract or shared component changes. Put
source-specific refresh and reproduction steps in `docs/runbooks/<id>.md`. Keep shared approval,
recovery and deployment steps in the
[publication runbook](docs/runbooks/publication.md).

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
