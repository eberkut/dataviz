# Where is the value created?

[The Second Label](https://eberkut.github.io/dataviz/the-second-label/) asks what €100 of
final demand for an industry's output supports, at that year's basic prices. The producer
buys inputs from suppliers who buy inputs in turn. At each step, the difference between
output and the cost of intermediate inputs is gross value added. It includes employee pay,
gross operating surplus and mixed income, and taxes less subsidies on production other
than taxes on products.

Each strip shows one producing country. Read left from the centre line to see how much
value the producer, its home country or the EU adds. The rest of the supply chain extends
to the right. Changing the boundary moves the strips without changing their order or
scale. The strips exclude net product taxes, so their lengths can differ.

## Two ways the leader changes

Compare the motor vehicle industries of Austria and Spain in 2024. The industry includes
trailers and semi-trailers. Each row below starts with the same €100 of final demand.

| Producer country | Producer | Home suppliers | Other EU | Outside EU | Net product taxes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Austria | €23.17 | €13.76 | €39.94 | €21.13 | €2.00 |
| Spain | €18.12 | €34.36 | €22.07 | €23.37 | €2.09 |

Austria's producer adds more directly. Spain's home suppliers contribute enough to put
Spain ahead at home, €52.47 against €36.93. Count the rest of the EU and Austria pulls
ahead again, €76.87 against €74.54. Germany alone contributes €18.91 to Austria's account
and €7.14 to Spain's. These comparisons change which origins count while keeping the same
production model.

To reproduce the totals from the [download](../../data/figaro/README.md), open
`accounts["2024"]["C29"]`. For each producer, read `direct`, then its own entry in `va`,
then sum `va` over the 27 producer codes. Round only the results. Adding Spain's first
three displayed amounts gives €74.55 because each was rounded separately.

## Read the contributions

- **Producer** counts only the direct value added by the selected industry and country.
- **Home suppliers** takes the rest of that country's value added. It includes production
  that feeds back into the same industry, even after an intermediate step abroad.
- **Other EU** sums value added in the other 26 member countries.
- **Outside EU** includes every remaining origin, including the rest-of-world group.

Net product taxes complete the €100 account. Subsidies can outweigh taxes. In Lithuania's
food, beverages and tobacco industry in 2024, value added totals €101.97 and the adjustment
is −€1.97. All four contributions are nonnegative in this edition. The overview gives
each EU producer equal weight, including industries with annual output below €5 billion.
The warning flags a small base for the ratios. It does not exclude the account.

For the leading foreign contributors, compare value added across all supplier rounds.
Exclude home and the rest-of-world group from the ranking. The group combines economies
that Eurostat does not separate and exceeds every named foreign contribution in 120 of
243 accounts in 2024. Equal amounts to the cent share a rank, ordered by country code.
The top five include all ties at the cutoff.

In 2024 Germany leads in 20 of the 27 motor vehicle accounts, China in three and the
United States in two. Switch to textiles, clothing and leather and the counts change
to nine, ten and three respectively. These counts give each producer one comparison,
regardless of how much it produces.

When tracing one origin, the ranking runs in the other direction. It compares that
origin’s contribution per €100 across the foreign producers. If the largest contribution
is below €2, the chart multiplies every line width by the same power of ten until the
largest is visible. The multiplier appears beside the key. Amounts stay in euros. A positive
amount that rounds to zero appears as <€0.01. Rankings still use rounded cents.

The industry comparison adds Other EU and Outside EU before rounding. With no producer
selected, it shows the average across the 27 countries and counts how often each named
foreign contributor leads. With a producer selected, it shows that producer’s foreign
total and its largest named foreign contribution.

## Does industry size change the answer?

In 2024, motor vehicles are the only one of the nine industries where the larger
contribution switches sides. With equal weight for each country, suppliers abroad
add €50.14 against €46.93 at home. Give larger producers more weight and home leads
by €58.28 to €39.56. Net product taxes average €2.93 and €2.17 respectively.
The same reversal occurs for motor vehicles in 2022 and 2023.

For each country, take its own entry in `va` for home, sum all other entries for
abroad and use `tax` for net product taxes. Average each amount across the 27
countries. For the output weights, multiply each country's amount by its `outputBn`
and divide the sum of those products by total `outputBn` for that industry and
year. Round only the final averages. The displayed amounts can sum to €100.01.

Both columns compare the same €100 accounts. Annual output includes goods used as
inputs by other industries, so a country's share of output need not match its
share of actual final demand.

## Reconstruct an account

The [calculation](../../src/dataviz/pipelines/figaro/source.py) uses the full annual
industry-by-industry table. Each of 50 areas has 64 industries. In the intermediate
input matrix `Z`, rows supply (`ind_ava`, `c_orig`) and columns use (`ind_use`, `c_dest`).
The source unit is millions of euros. For vehicles (`C29`) in 2024, Spain supplies Austria
with €153.390 million of inputs. The reverse flow is €78.566 million.

1. For each column, add employee compensation (`D1`), gross operating surplus and mixed
   income (`B2A3G`) and other net production taxes (`D29X39`) to obtain value added `V`.
2. Calculate output `x` as the column sum of `Z` plus `V` and net product taxes (`D21X31`).
   Austrian vehicles give 13,517.935 + 4,089.330 + 44.769 = 17,652.034 million euros.
   Direct value added is 100 × 4,089.330 / 17,652.034 = €23.17 per €100.
3. Divide each column of `Z` by its output to get the input coefficients `A`. A zero-output
   industry must have zero flows. Give it zero coefficients and withhold any account
   requiring it as the final producer.
4. Solve `(I − A)y = 100e`, where `e` selects the producer. The required output `y` includes
   the initial €100, the first round of inputs `100Ae`, the next round `100A²e` and so on.
5. Multiply each industry's required output by its `V/x` and sum by origin. Apply
   `D21X31/x` to the same output and sum across all origins. Together the results must
   equal €100 within €0.000001 before rounding.

Stopping after the first supplier round can change the ranking. For Estonian computer,
electronic and optical products in 2024, that round gives Finland €3.18 and China €2.49.
Including all rounds gives Finland €5.43 and China €11.69. These are industry averages
under fixed input proportions. They cannot trace a shipment, identify the origin of a
particular item, explain a retail price or predict substitution if a supplier disappears.

Eurostat [estimates missing tables and revises earlier years][metadata]. All three years
come from one release. Differences over time can reflect price changes as well as shifts
in production or sourcing.

[metadata]: https://ec.europa.eu/eurostat/cache/metadata/en/naio_10_fcp_esms.htm
