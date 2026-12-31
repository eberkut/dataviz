# What We Unearth

Which goods and services account for the most mining to meet EU demand? Eurostat’s
[material footprint accounts](https://ec.europa.eu/eurostat/cache/metadata/EN/env_ac_rme_esms.htm)
attribute extraction along the supply chain to the final use of a product. For example, copper
ore used to make wiring installed in a new building can count towards construction.

A tonne here means a tonne of
[gross ore](https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Glossary%3AMetal_ores)
before processing. These estimates cannot tell us the weight of refined metal in a building,
the volume of a mine, how much waste rock was removed or where the mining took place.

## Reproduce the EU comparison

In [material footprints by final use of products](https://doi.org/10.2908/ENV_AC_RMEFD),
select the EU (`EU27_2020`) and raw material consumption (`RMC`). For a given year and ore,
rank all 64 [product categories](../../web/src/projects/materials/categories.ts) by tonnes.
Ties follow classification order. Missing values appear last. If any use is missing,
the chart withholds the leader for that ore and the download labels the ranking incomplete.

The [matrix](../../web/src/projects/materials/view.ts) shows the eight highest-ranked uses,
the leading use of each ore and the selected product. Bars show tonnes for the selected ore.
Ranks refer to all 64 uses. Narrow screens group ores by their leading use below the bars.
Choose an ore in a group to see its leader and ranking for the same year.
Each circle’s area represents the product’s share of the ore in its column. Divide the
product estimate by Eurostat’s `TOTAL` for that ore and year. Equal areas can represent very
different tonnages. A missing or zero total gives no share.

The [annual chart](../../web/src/projects/materials/history.ts) compares the selected use
with the largest other use of that ore in the latest complete year. The pair stays fixed
as the reader changes years. Divide each use by that year’s published total. The bars show
tonnes for the selected use, which can rise even as its share falls. A missing total or a
zero total breaks both lines.

For silver ore, motor vehicles and trailers accounted for 16.13% in 2017, just below the
16.19% for furniture and other manufactured goods. In 2018 the shares were 17.24% and
16.00%. To count changes in the leading use, compare the top category across all 64 uses
in consecutive years. Count an ore only if each year has a complete ranking and a single
leader. The leader changed five times for silver ore between 2010 and 2024. The same use
led every year in ten of the twelve ore categories.

| Material in 2024 | Largest final use | Tonnes | Published total (t) | Share |
| --- | --- | ---: | ---: | ---: |
| All metal ores (`MF2`) | Construction (`CPA_F`) | 124,286,046 | 669,999,795 | 18.6% |
| Copper (`MF221`) | Construction (`CPA_F`) | 56,975,857 | 249,533,205 | 22.8% |
| Bauxite and other aluminium ores (`MF227`) | Motor vehicles and trailers (`CPA_C29`) | 7,423,371 | 33,779,294 | 22.0% |
| Lead (`MF223`) | Electrical equipment (`CPA_C27`) | 2,094,662 | 6,110,122 | 34.3% |
| Tin (`MF225`) | Computers, electronics and optics (`CPA_C26`) | 745,518 | 2,314,126 | 32.2% |

In 2024, construction accounted for 39,191,699 tonnes of iron ore (`MF21`) and 56,975,857 tonnes
of copper ore (`MF221`). Their sum, 96,167,556 tonnes, exceeded the 71,476,506 tonnes of all metal
ores (`MF2`) attributed to motor vehicles and trailers (`CPA_C29`). The comparison held every year
from 2010 to 2024. The smallest difference was 1,932,163 tonnes in 2017.

Construction ranked first for all metal ores combined every year from 2010 to 2024.
It led for five of the 12 individual ore categories in 2024. The aggregate weights each
category by tonnage, so copper contributes far more than tin. Eurostat gives no uncertainty
intervals for these estimates. Small differences in rank may be inconclusive.

Eurostat combines furniture and other manufactured goods in `CPA_C31_32`. The
[CPA classification](https://ec.europa.eu/eurostat/documents/6495078/19716404/CPA2008structureexplanatorynotesEN.pdf/f655ffea-01f4-47db-108e-4d35da5991d9?t=1722511832285#page=140)
includes jewellery under 32.12. The combined estimate for gold ore cannot identify the share
attributable to jewellery alone.
[Eurostat’s definition of raw material consumption](https://ec.europa.eu/eurostat/cache/metadata/en/env_ac_rme_esms.htm)
excludes gold held as an asset.

### Why mining led for uranium and thorium in 2020

In the December 2026 product table, select `MF228`, mining and quarrying (`CPA_B`), EU-27
and 2020. The footprint of 10,470,859 t (`RMC`) includes 10,459,919 t of inventory changes
and net acquisitions of valuables (`RMC_P52_53`). The table combines those two components.
Consumption (`RMC_P3`) and fixed capital formation (`RMC_P51G`) account for 10,543 t and
397 t respectively. These are contributions to demand, not quantities used to operate mines.
The page shows this example only for the verified product file. Recheck all four entries
and the 19,433,657 t denominator before updating the source digest in the page.

### Why some values are negative

Final demand includes consumption, investment and changes in inventories and valuables.
A drawdown can outweigh the other contributions. In 2024 the tin ore estimate for mining and
quarrying (`CPA_B`) was −20,496 t. To check the accounting in the original Eurostat table,
add final consumption (`RMC_P3`, 1,445 t), gross fixed capital formation (`RMC_P51G`, 355 t)
and the change in inventories and valuables (`RMC_P52_53`, −22,296 t).

The minus sign in the matrix marks a net accounting adjustment. Of 11,520 individual ore
and product observations in 2010–2024, 184 were negative. Dropping them would overstate the sum.

## Compare countries

In [material footprints, main indicators](https://doi.org/10.2908/ENV_AC_RME), select all metal
ores (`MF2`). Domestic extraction (`DE`) includes ore mined for export. The consumption footprint
(`RMC`) counts ore mined anywhere to meet the country’s final demand. These figures cover all
27 EU countries. The table gives no national breakdown by final product.

The [country chart](../../web/src/projects/materials/national.ts) orders countries by footprint
minus domestic extraction in tonnes. The points share a fixed linear scale across years. Circle
area represents tonnes on a common scale. The difference and ratio cannot measure imports or
self-sufficiency.

In 2024 the footprint exceeded domestic extraction in 24 countries. In France, dividing the
imputed footprint of 91,738,114 t by 155,993 t mined domestically gives 588.1. The small
denominator makes this ratio unusually large. Thirteen countries reported zero extraction.
The page omits the ratio when extraction is zero or either estimate is missing.

## Check the download

The [manifest](../../data/materials/manifest.json) records the series, retrieval date and SHA-256
of each decompressed TSV. The [parser](../../src/dataviz/pipelines/materials/source.py) reads
dimensions by name because the tables use different orders. It selects annual observations
(`freq=A`) in thousands of tonnes (`unit=THS_T`) and multiplies decimal values by 1,000 to obtain
integer tonnes. The [data guide](../../data/materials/README.md) explains the keys and flags.

Use the published `MF2` and `TOTAL` values directly. Adding an aggregate to its components would
double count extraction. The parser excludes the intermediate subtotals `MF22` and `MF226`.
It checks each complete breakdown against the published total, allowing half a tonne of
rounding per term, including the total. The largest permitted whole-tonne discrepancies are
32 t across 64 products and 6 t across 12 ores. For each shared year, the sum of the 27 national
footprints must also agree with the EU total in the product table to within 14 t. A missing term
prevents that check.

The common period starts in 2010 and ends at the latest year with every selected input in both
tables. The 24 December 2026 download includes 2025 domestic extraction for all 27 countries
but no 2025 consumption footprints. Both views therefore stop in 2024.

Follow the [refresh runbook](../runbooks/materials.md) to replay archived files or review a
revision. The [parser tests](../../tests/unit/test_materials.py) exercise rounding, missing cells
and flags. The [refresh tests](../../tests/integration/test_materials_refresh.py) check the
selected figures and the conditions for replacing them.
