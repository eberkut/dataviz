# What We Unearth data

[materials.json](materials.json) contains annual Eurostat estimates in tonnes of gross metal
ore. The [manifest](manifest.json) lists the series, source URLs and SHA-256 digests of the
decompressed tables. The [schema](../../schemas/materials.json) describes the download.

| Source | Selection |
| --- | --- |
| [Material footprints by final use of products](https://doi.org/10.2908/ENV_AC_RMEFD) | EU final demand, four ores, four product groups and total demand |
| [Material footprints, main indicators](https://doi.org/10.2908/ENV_AC_RME) | All metal ores, domestic extraction and consumption footprint in ten countries |

Each cell records integer tonnes in `t` and Eurostat status codes in `flags`. A null
value is missing. Code `i` means imputed and `e` means estimated. The download retains
incomplete years after the latest common year so readers can check the cutoff.

Eurostat supplied the statistical data, accessed on 24 December 2026. The author converted units and
calculated group totals, differences, residuals and shares. Eurostat is not responsible for these
calculations or their interpretation. See the
[reuse conditions](https://ec.europa.eu/eurostat/help/copyright-notice) and
[statistical metadata](https://ec.europa.eu/eurostat/cache/metadata/EN/env_ac_rme_esms.htm).

Read the [method](../../docs/methodology/materials.md) or
[review a new edition](../../docs/runbooks/materials.md).
