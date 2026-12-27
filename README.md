# dataviz

dataviz is a [collection of interactive stories](https://eberkut.github.io/dataviz/) built from
public data.

Explore a question in the browser, then follow a result back to its source. Each publication
includes the data and the steps to reproduce its calculations.

## Publications

[**The Last Byte**](https://eberkut.github.io/dataviz/the-last-byte/) (English) explores what
slows a download or a restore. Compare network tests around the world, race a hard drive
against magnetic tape and look inside a cartridge.
[Method](docs/methodology/bytes.md) · [Data and attribution](data/bytes/README.md)

[**À contre-courant**](https://eberkut.github.io/dataviz/a-contre-courant/) (French) asks how
much of every 100 litres withdrawn is consumed. Compare the seasons across 40 basins in
metropolitan France using simulations for 2020.
[Method](docs/methodology/water.md) · [Data and attribution](data/water/README.md)

[**The Second Label**](https://eberkut.github.io/dataviz/the-second-label/) (English) traces
where each €100 of demand for an EU industry's output creates value. Compare the producer's
contribution with those of suppliers at home and abroad.
[Method](docs/methodology/figaro.md) · [Data and attribution](data/figaro/README.md)

[**Running Empty**](https://eberkut.github.io/dataviz/running-empty/) (English) compares the
share of container traffic that arrives or leaves empty. See how the pattern changes when
a busy port counts for more than a small one.
[Method](docs/methodology/ports.md) · [Data and attribution](data/ports/README.md)

[**What We Unearth**](https://eberkut.github.io/dataviz/what-we-unearth/) (English) traces
the metal ores mined worldwide to supply EU goods and services. Compare what each EU country
mines with the extraction needed to meet its demand.
[Method](docs/methodology/materials.md) · [Data and attribution](data/materials/README.md)

[**Dehors quand même**](https://eberkut.github.io/dataviz/dehors-quand-meme/) (French) asks how
often a change of departure time would have let you walk between showers in metropolitan France.
[Method](docs/methodology/weather.md) · [Data and attribution](data/weather/README.md)

[**Are We There Yet?**](https://eberkut.github.io/dataviz/are-we-there-yet/) (English) lets you
decide when to stop a coding agent, how long to wait for a passing answer and whether to restart.
[Method](docs/methodology/waiting.md) · [Data and attribution](data/waiting/README.md)

[**À prix mûr**](https://eberkut.github.io/dataviz/a-prix-mur/) (French) asks when French fruit
and vegetables cost no more than comparable imports in supermarkets.
[Method](docs/methodology/prices.md) · [Data and attribution](data/prices/README.md)

## How the site works

Each publication has its own data pipeline, calculations and visual design. Python validates
the source data and prepares dated editions. The [edition index](data/snapshots.json) selects
the approved data for each publication.

Astro builds the [registered pages](web/src/lib/projects.json) as one static site. TypeScript
handles interactions in the browser. The charts use HTML, CSS and SVG, with D3 for selected
layouts. GitHub Actions checks the site and deploys it to GitHub Pages.

## Documentation

- [Set up a local preview](CONTRIBUTING.md#local-preview) with the example data.
- [Design an interactive publication](docs/design.md).
- [Run the tests and quality checks](CONTRIBUTING.md#checks).
- [Trace the data from source to chart](docs/architecture.md).
- [Add a publication](docs/architecture.md#adding-a-publication).
- [Review a data refresh, publish or recover the site](docs/runbooks/publication.md).

[Code (Apache-2.0)](LICENSE) ·
[Text and illustrations (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) ·
[Font licenses](web/public/fonts.txt)
