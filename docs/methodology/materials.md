# What We Unearth

How much ore is mined worldwide to meet EU demand for construction work, compared with demand
for electronics, electrical equipment and motor vehicles? Eurostat’s
[material footprint accounts](https://ec.europa.eu/eurostat/cache/metadata/EN/env_ac_rme_esms.htm)
attribute extraction along the supply chain to the final use of a product. Final demand includes
consumption and investment. For example, ore used to make wiring installed in a new building can
count towards construction.

The unit is a tonne of
[gross ore](https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Glossary%3AMetal_ores)
before processing. These estimates cannot tell us the weight of refined metal in a building, the
volume of a mine, how much waste rock was removed or where the mining took place.

## Reproduce the EU comparison

In [material footprints by final use of products](https://doi.org/10.2908/ENV_AC_RMEFD),
select `EU27_2020` and raw material consumption (`RMC`). For each year and ore, compare
construction and construction works (`CPA_F`) with the sum of three groups.

- `CPA_C26` covers computer, electronic and optical products.
- `CPA_C27` covers electrical equipment.
- `CPA_C29` covers motor vehicles, trailers and semi-trailers.

| Ore in 2024 | Material | Construction (t) | Three groups (t) | Construction minus three groups (t) |
| --- | --- | ---: | ---: | ---: |
| Copper | `MF221` | 56,975,857 | 43,598,045 | 13,377,812 |
| Iron | `MF21` | 39,191,699 | 43,467,650 | −4,275,951 |
| Bauxite and other aluminium ores | `MF227` | 5,328,819 | 10,616,319 | −5,287,500 |
| Nickel | `MF222` | 3,346,974 | 3,281,998 | 64,976 |

For copper, the three values sum to 15,265,247 + 13,856,856 + 14,475,942 = 43,598,045 t.
Subtract both sides from the EU total (`TOTAL`, 249,533,205 t) to get 148,959,303 t for other
final uses. Dividing by the total gives 59.7%. Shares round independently. The four ores stay
separate. Adding a parent material to its subcategories would double count some extraction.

The [city](../../web/src/projects/materials/city.ts) shows both estimates on a single depth scale
across years and ores. The optional close-up rescales both sides together. The annual chart uses
a separate symmetric scale for each ore so that small differences remain visible. The table gives
exact differences between the published estimates. The source supplies no uncertainty intervals
for these cells, so the small lead for nickel warrants particular caution.

## Compare countries

In [material footprints, main indicators](https://doi.org/10.2908/ENV_AC_RME), select all metal
ores (`MF2`). Domestic extraction (`DE`) includes ore mined for export. The consumption footprint
(`RMC`) includes ore mined abroad to supply domestic final demand. The country view compares these
totals for ten countries. It cannot provide a national breakdown by final product.

In France in 2024, the imputed footprint of 91,738,114 t divided by 155,993 t of domestic
extraction gives 588.1. The small denominator makes this ratio unusually large. Neither the
ratio nor the difference measures imports or self-sufficiency. The page omits the ratio if either
value is missing or extraction is zero.

## Read the source files

The [manifest](../../data/materials/manifest.json) records the series, retrieval date and SHA-256
of each decompressed TSV. The [parser](../../src/dataviz/pipelines/materials/source.py) reads
dimensions by name because the tables use different orders. It selects annual observations
(`freq=A`) in thousands of tonnes (`unit=THS_T`) and multiplies the decimal values by 1,000
before doing any arithmetic.

In the [download](../../data/materials/materials.json), each cell contains integer tonnes (`t`)
and source flags (`flags`). A colon in the source becomes `null`. Code `e` means estimated and
`i` means imputed. An unflagged estimate still has uncertainty. Sums and differences carry the
union of their inputs’ flags. A missing input makes the result unavailable.

The common period starts in 2010 and ends at the latest year with every selected input in both
tables. The 24 December 2026 download has 240 EU comparison values, 60 EU totals and 300 national
values through 2024. The national table also has ten extraction values for 2025 and ten missing
footprints. The download retains those cells. Neither chart advances to 2025.

Follow the [refresh runbook](../runbooks/materials.md) to replay archived files or review a
revision. The [parser tests](../../tests/unit/test_materials.py) exercise missing cells and flags.
The [refresh tests](../../tests/integration/test_materials_refresh.py) check the selected figures
and the conditions for replacing them.
