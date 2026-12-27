# How much of the water withdrawn is consumed?

[À contre-courant](https://eberkut.github.io/dataviz/a-contre-courant/) follows water use
across 40 basins in metropolitan France. In July, the model puts consumption at 45.57 litres
per 100 litres withdrawn. For irrigation alone the figure is 86.89 litres. For energy it is
4.04 litres.

France Stratégie's [study][study] simulates demand using the actual weather of 2020, a dry
year. Withdrawals measure fresh water taken from surface or underground sources. Consumption
is the portion that does not return directly to the environment. The difference gives an
estimate of returns. The accounts cannot locate a return, tell when it happens or establish
how much water is available downstream.

## Reproduce the July split

The [download](../../data/water/README.md) pairs withdrawals and consumption by basin, use
and month. It comes from column D of the two detailed tables in the [workbook][workbook].
The [reproduction guide](../runbooks/water.md) explains how to check the source and where
the supporting tables differ.

1. Take the seventh monthly pair for each reported use in each basin. Sum each side separately
   across the 257 pairs. Divide by 100 to convert the stored units to millions of cubic metres.
2. Subtract consumption from withdrawals for estimated returns. In July the calculation is
   3,221.30 − 1,467.84 = 1,753.46 million m³.
3. Divide consumption by withdrawals and multiply by 100. This gives 45.57 litres consumed
   per 100 litres withdrawn. A month with zero withdrawals has no such ratio.

For an individual basin or use, select the matching pairs before adding them. This gives
larger withdrawals proportionally more weight in the split.

## Why does July stand out?

The almanac asks how much of the year's activity falls in one month. Keep the same basins
and uses in both the monthly and annual totals. Each series has its own denominator.

| Metropolitan France | July, million m³ | Year, million m³ | July's share |
| --- | ---: | ---: | ---: |
| Withdrawals | 3,221.30 | 30,792.29 | 10.46% |
| Consumption | 1,467.84 | 5,019.37 | 29.24% |

Consumption is smaller in volume but more concentrated in July. July is the only month
when its annual share exceeds the withdrawal share in all 40 basins. In August, Charente
is the sole exception. The [browser model](../../web/src/projects/water/model.ts) compares
the shares before display rounding and counts each eligible basin once.

Each monthly input is reported in units of 10,000 m³. Allow half a unit on either side
of each reported value, with zero as the floor. Sum the bounds across the selected uses
and basins. The smallest monthly share combines the low month with the high values for
the other eleven months. Reverse those choices for the largest share. Count a lead only
when the two ranges are disjoint. Keep exact ties in the published shares separate.

Overlap means rounding could explain the difference. It gives no probability. For Sambre
irrigation, applying a constant 85% to the reported withdrawals and rounding to the nearest
unit reproduces all twelve consumption entries. In July, the ranges overlap in all 40
basins for irrigation alone.

## Which basins count?

A zero month contributes 0% when the annual total is positive. If the year totals zero,
the volume remains visible and the share is undefined. A missing use has no volumes or
shares. Three examples illustrate the difference.

- **Corse, canals.** July withdrawals account for 0.10 of 3.44 million m³, or 2.91%.
  Consumption is zero all year. The July split gives zero litres consumed per 100 withdrawn,
  but there is no annual consumption share.
- **Seine aval, canals.** Both annual totals are zero.
- **Corse, energy.** The workbook contains no record for this use.

Both annual totals must be positive for a comparison. Canals qualify in 23 basins. Five
others report positive withdrawals and zero consumption. Twelve report two zero totals.
Energy qualifies in 16 basins, with one reporting two zero totals and 23 missing. Each
other use qualifies in all 40. Excluded basins remain selectable.

## How much does the mix of uses matter?

Repeat the sums after leaving out one use at a time, keeping all other volumes unchanged.
These checks describe how each use contributes to the result. They cannot predict how
water would be used if demand changed.

- **Irrigation.** June through August account for more than half of annual consumption in
  24 basins and more than half of withdrawals in six. Without irrigation, neither measure
  passes halfway in any basin. The summer share of consumption still exceeds the summer
  share of withdrawals in 38 basins.
- **Canals.** In eight basins, withdrawals fall between January and July while consumption
  rises. Without canals, only two basins show that pattern.

The [report][report] explains how the model distributes demand through the year. For
navigable canals it allocates 11% of annual withdrawals to each month from October through
May and 3% to each remaining month. For the Garonne system the weights are 10% and 5%.
Electricity production follows monthly averages for 2012–2020. These assumptions limit
what the seasonal profiles can tell us about individual months or present-day water stress.

[study]: https://www.strategie-plan.gouv.fr/publications/demande-eau-prospective-territorialisee-lhorizon-2050
[workbook]: https://www.strategie-plan.gouv.fr/files/2025-02/Prelevements%20et%20Consommations_Publication.xlsx
[report]: https://www.strategie-plan.gouv.fr/files/files/Publications/2025/2025-01-21%20-%20Eau/FS-2025-Rapport-EAU-21mai.pdf
