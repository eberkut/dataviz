# dataviz

Interactive stories built from public data.

**À prix mûr** asks when French produce costs no more than comparable imports. In the June
supermarket surveys, changing from loose courgettes to a 1 kg net changes the answer even when the
weeks stay the same. [Method](docs/methodology/prices.md) ·
[Data and attribution](data/prices/README.md)

## Try the June comparison

You need Git, [Python](.python-version), [Node.js](web/.node-version) with npm and
[uv](https://docs.astral.sh/uv/). Use the linked runtime versions and the uv version specified by
`tool.uv.required-version` in [pyproject.toml](pyproject.toml). Install the locked dependencies
from the repository root.

```bash
uv sync --locked --all-groups
npm --prefix web ci
```

Prepare the June observations and start Astro. Both commands work offline after installation.

```bash
uv run python -m dataviz prepare --profile fixtures
npm --prefix web run dev
```

Leave the server running. Open [the local collection](http://localhost:4321/dataviz/) and choose
**Explorer À prix mûr**. The banner identifies the example. Only June contains prices in this
edition.

Leave **Comparer les mêmes semaines** checked and the premium at zero.

1. Switch from **En vrac** to **En filet de 1 kg**. The French price was equal or lower in
   **16/17** weeks for loose courgettes and **3/17** for nets.
2. Raise **Supplément accepté** to **0,25 €/kg**. The counts become **17/17** and **13/17**. Both
   denominators include only weeks with prices for both origins in both formats.
3. Under **Au fil des semaines**, select 15 June 2023. In 1 kg nets, French courgettes cost
   €2.36/kg and imports cost €2.03/kg. The €0.33/kg difference exceeds your limit.
4. Open **Tableau des prix hebdomadaires** to compare that week with the rest of June.
5. Choose **Partager** to link to the selected week. The **PNG** and **SVG** downloads include
   that week's prices.

These are weekly national averages in French supermarkets. They cannot establish availability or
prices at a particular shop.

## Explore the project

- [Contributor setup and checks](CONTRIBUTING.md)
- [Architecture and data contracts](docs/architecture.md)
- [Refreshing, publishing and recovering an edition](docs/runbooks/publication.md)

[Code (Apache-2.0)](LICENSE) ·
[Text and illustrations (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) ·
[Font licenses](web/public/fonts.txt)
