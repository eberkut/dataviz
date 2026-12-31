# How much container traffic runs empty?

[Running Empty](https://eberkut.github.io/dataviz/running-empty/) measures the share of
container capacity handled at a port in empty containers. One twenty-foot container counts
as one twenty-foot equivalent unit (TEU). A forty-foot container counts as two. The same
container can count at several ports, or twice at one port if unloaded and loaded again.
These records cannot trace a journey or explain why a container travelled empty.

## Compare arrivals and departures

In the [quarterly data](../../data/ports/README.md), add the four quarters separately for
each column. Divide empty arrivals by all arrivals and empty departures by all departures.
For the overall share, divide the sum of both empty counts by the sum of both totals.
Calculate differences in percentage points before rounding.

| Port in 2025 | Empty / arriving TEU | Arriving | Empty / departing TEU | Departing | Overall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alicante (ES) | 62,996 / 96,276 | 65.43% | 18,780 / 97,144 | 19.33% | 42.28% |
| Caniçal (PT) | 4,228 / 74,304 | 5.69% | 58,800 / 74,685 | 78.73% | 42.30% |
| Civitavecchia (IT) | 21,354 / 135,107 | 15.81% | 11,479 / 42,433 | 27.05% | 18.49% |

The first two ports have almost the same overall share. Most of Alicante's empty TEU
arrived, while most of Caniçal's left. Nothing in this comparison establishes a shipping
link between them.

When you pick a port, the [model](../../web/src/projects/ports/model.ts) suggests the other
eligible port with the closest unrounded overall share, breaking ties by reporting code.
The example pair uses a narrower search. Each port must have a gap of at least 20 percentage
points, in opposite directions, and their overall shares must be within one point. Among
these pairs, the closest overall shares win. A tie favours the largest difference in gaps.

Civitavecchia received more empty TEU than it sent out. Yet the empty share was higher
on departure because the port handled so much less departing traffic.

## Count ports or pool traffic

The opening selection includes 71 ports in 20 EU countries that each handled at least
100,000 TEU in 2025, counting arrivals and departures together. At 31 ports the two
empty shares differ by at least 20 percentage points in either direction.

- **Each port counts equally**. Average the individual percentages separately for arrivals,
  departures and overall traffic. A small port has the same influence as a large one.
- **Weight by traffic**. Sum the counts across ports before dividing. Each port's width shows
  total traffic. Only arrivals contribute to the pooled arrival share, and only departures
  contribute to the departure share.

[Select Spain in 2025](https://eberkut.github.io/dataviz/running-empty/?year=2025&country=ES)
and keep the 100,000 TEU minimum. Nine of 13 ports had a higher empty share on
arrival. The mean was 40.30% arriving and 22.86% departing. Pooling reverses the order.
The arrival share was 2,294,029 / 9,556,486 = 24.00%, against 2,380,011 / 9,490,924 = 25.08%
on departure. Raise the minimum to 250,000 TEU and nine ports remain. Both calculations
now give a higher share on departure.

## Compare the same ports over time

The annual selection can gain or lose ports each year. The history chart keeps only codes
that qualify in every year from 2017 through 2025 under the selected country, reporting
area and minimum traffic. This leaves 58 ports at the opening settings.

Across those 58 ports, the pooled empty share of arrivals fell from 18.26% in 2017 to
16.73% in 2025. The departure share rose from 14.51% to 24.28%. It first exceeded the
arrival share in 2022. Giving every port equal weight moves that crossover to 2024.

To check the influence of a large port, remove Rotterdam (NL, `NL_0NLRTM`) from the
same 58 codes in the download and pool the remaining 57 in each year. In 2022 the
departure share was still lower, 17.18% against 17.33% arriving. It first exceeded
the arrival share in 2023. These dates describe the selected ports only.

## Coverage and exclusions

Eurostat records 0 empty TEU out of 190,690 at Ravenna in 2020 and 4 out of 121,778 in 2021. The
[port authority’s December 2021 report, table 4](https://www.port.ravenna.it/media/files/12_Report-dicembre-2021_con-TABELLE_rev-220216.pdf#page=44)
gives 44,957 out of 194,868 and 50,374 out of 212,926 respectively. The cause remains unresolved.
Both years retain their Eurostat figures in the series and aggregates. The comparison flags those
years and omits them from suggested contrasting examples.

The [extractor](../../src/dataviz/pipelines/ports/source.py) selects all cargo types and
all partners (`cargo=TOTAL`, `par_mar=TOTAL`), including domestic traffic where reported.
For each named statistical port it selects both directions (`IN`, `OUT`) and both load
statuses (`EMPTY`, `TOTAL`) in TEU. It excludes geographic totals, residual groups,
offshore, confidential and unknown entries.

A year requires 16 unflagged nonnegative integers. Empty counts cannot exceed totals in any
quarter. Each direction needs positive traffic over the year. For example, Ghent (BE) drops
out in 2017 and 2018 because Eurostat recorded more empty departures than total departures
in at least one quarter of each year. Seven of the 6,772 retained quarters have zero traffic
in at least one direction. That direction has no percentage for the quarter. Its zero counts
still enter the annual sums.

The download contains 1,693 complete port-years. HaminaKotka (FI) meets the quarterly rules,
but Eurostat reports 575,112 TEU in 2025 against 610,419 for international traffic alone in
[Statistics Finland table 12iz](https://pxdata.stat.fi/PXWeb/pxweb/en/StatFin/StatFin__uvliik/12iz.px)
(port FIKTK, both directions, all traffic types). The Finnish figure is higher in every year
examined. The difference remains unexplained.

This is a judgement call. The discrepancy at HaminaKotka spans the entire series, so we
exclude the port from comparisons. At Ravenna the conflicting evidence concerns two years.
Keeping Eurostat’s figures avoids dropping the port from the fixed panel or mixing sources.
Excluding HaminaKotka leaves 234 selectable codes across the period and 181 in 2025 across all
reporting areas with no traffic minimum.

The EU filter uses the same 27 countries throughout, including their reporting territories.
The wider selection also includes Norway, Türkiye and UK records through 2019. In 2022
Antwerp-Bruges replaced Antwerpen and Zeebrugge, and HAROPA replaced Le Havre and Rouen.
The chart keeps these codes separate. Eurostat's
[maritime metadata](https://ec.europa.eu/eurostat/cache/metadata/en/mar_esms.htm)
also document estimates of Dutch outbound empties assigned to an unknown partner. These
contribute to the total across partners.
