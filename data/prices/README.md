# French supermarket prices

[prices.json](prices.json) contains weekly national averages from FranceAgriMer's Réseau des
nouvelles des marchés (RNM), Détail GMS. The surveys cover
[vegetables (M2502)](https://rnm.franceagrimer.fr/prix?M2502:12MOIS) and
[fruit (M2503)](https://rnm.franceagrimer.fr/prix?M2503:12MOIS).

Each pair gives the French price first and the price for other origins second, in euro cents per
kilogram including VAT. A null value means the survey has no quote for that origin. The
[manifest](manifest.json) records the survey period, retrieval date, pair counts and file digest.
Each series uses the same Thursday calendar. The `sources` records identify the market, URL, cutoff
Monday and SHA-256 of each response. Follow the [price runbook](../../docs/runbooks/prices.md) to
check a new survey or a correction.

## Attribution and reuse

FranceAgriMer owns the observations. Its
[reuse conditions](https://rnm.franceagrimer.fr/rnm/infolegal.shtml) require precise attribution and
preservation of the information's integrity. These conditions also apply to the
[June example](../../tests/fixtures/prices.json).

When citing an edition, include the survey period and retrieval date from the manifest. For example,
the June comparison uses the following source.

> FranceAgriMer, Réseau des nouvelles des marchés, Détail GMS, M2502, June 2021–2026. Retrieved 22
> December 2026.

The [price method](../../docs/methodology/prices.md) describes how À prix mûr selects products,
matches weeks and calculates the shares. FranceAgriMer supplies the prices. The comparison and
charts are the work of the dataviz contributors.
