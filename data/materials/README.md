# What We Unearth data

[materials.json](materials.json) contains annual Eurostat estimates in tonnes of gross metal
ore. The [manifest](manifest.json) lists the series, source URLs and SHA-256 digests of the
decompressed tables. The [schema](../../schemas/materials.json) describes the download.

| Source | Selection |
| --- | --- |
| [Material footprints by final use of products](https://doi.org/10.2908/ENV_AC_RMEFD) | EU final demand for 12 metal ore categories across 64 product categories, with published totals |
| [Material footprints, main indicators](https://doi.org/10.2908/ENV_AC_RME) | Domestic extraction and consumption footprint for all metal ores combined in each of the 27 EU countries |

Each cell records integer tonnes in `t` and Eurostat status codes in `flags`. A null
value is missing. Code `i` means imputed and `e` means estimated. The download retains
incomplete years after the latest common year so readers can check the cutoff.

In version 2, look up EU figures by year, material and product under `products`. Use `MF2` for all
metal ores and `TOTAL` for all final uses. Adding either aggregate to its components would count
the same ore twice. Individual product entries can be negative because the accounts include
changes in inventories and valuables.

Under `countries`, look up a year and country code, then `DE` for domestic extraction or `RMC`
for the footprint of domestic demand. The country figures have no product breakdown.

Eurostat supplied the statistical data, accessed on 24 December 2026. The author converted units
and calculated differences, ratios and shares. Eurostat is not responsible for these
calculations or their interpretation. See the
[reuse conditions](https://ec.europa.eu/eurostat/help/copyright-notice) and
[statistical metadata](https://ec.europa.eu/eurostat/cache/metadata/EN/env_ac_rme_esms.htm).

Read the [method](../../docs/methodology/materials.md) or
[review a new edition](../../docs/runbooks/materials.md).
