# À prix mûr · Comparing prices by origin

For each product, the chart shows how often the French price fell within the buyer's chosen premium
over the imported price. Each week with comparable national supermarket prices has the same weight,
regardless of sales volume or the number of stores surveyed.

## Source

FranceAgriMer publishes weekly national prices through the Réseau des nouvelles des marchés (RNM).
See the [survey description](https://rnm.franceagrimer.fr/rnm/enquetes.shtml) and
[data guide](../../data/prices/README.md) for market links, field definitions and reuse terms.
The [weekly backfill](../runbooks/prices.md) can revise earlier prices. Use the same
[snapshot](../../data/prices/prices.json) when comparing results.

## Product selection

The catalogue covers 23 series. Each has at least five weeks with both prices in at least two
calendar months, pooling the survey years. For example, a product with five matched weeks in June
and six in July meets this criterion. Each origin also has at least one quote in every rolling
52-week window of the December 2026 capture. These checks guide product selection. They do not
guarantee that both origins appear in the same week each year.

Organic courgettes have their own series. Only the two conventional courgette formats share the
matched-week control. For apricots the loose label specifies a size range and the tray label does
not, so the two series remain separate.

## Method 1

1. Read the weekly form on each market page. Round its date back to Monday and request the 52
   completed weeks ending the preceding Sunday. Repeat from the first returned week's Monday until
   the series reaches January 2021. Check market, tax basis, week order and window boundaries.
   Require all selected labels in each full window. In the oldest window, which can extend before
   2021, treat omitted products as missing.
2. Decode CP1252 SYLK cells by row and column. Normalize whitespace and Unicode composition. For
   each of the [selected labels](../../src/dataviz/pipelines/prices/source.py), replace only the
   origin token `France` with `hors Fr.` to identify its counterpart. Packaging, variety, grade and
   organic status must match wherever the label specifies them. For example, the organic courgette
   label gives no packaging information. Exclude specific foreign countries and unmatched products.
3. Keep each price in integer euro cents per kilogram including VAT. A 500 g pack quoted per
   kilogram needs no further conversion. An absent quote remains null. Group weeks by the month and
   year of their Thursday. The date identifies a survey week. RNM reports weekly averages.
4. Subtract the outside-France price from the French price. A nonpositive difference qualifies even
   at zero premium. A positive difference qualifies up to and including the selected premium. With
   either price missing, omit the week from both counts.
5. For matched courgettes, require both prices for both packs in the same week. In independent mode,
   apply the two-price requirement separately to each pack. An empty denominator gives no estimate.

## Read the catalogue

The opening calendars show one month per season. Each count covers the month at the centre
of its calendar. If the chosen month has no comparable weeks, the example uses the month
with the most comparable weeks.
A product with no comparable weeks appears only in the catalogue. The bundled example only has
June prices.

Choose a product and press **Voir les prix** to open its weekly detail. Expand **Comparer les
23 produits** to see every calendar or choose one month for the whole catalogue. The separate
**Tableau des résultats mois par mois** shows all months together.

Each ring represents one survey year, oldest at the centre. The count pools comparable weeks
across the displayed years. Weeks with either price missing contribute to neither number.
The monthly view uses the same rule for a single calendar month. Its bar shows the share of
comparable weeks when the French price was no higher than the imported price. The counts
beside each bar show how much evidence supports it.

Each series uses its own weeks. From **Toute l’année**, selecting a product opens its month
with the most comparable weeks, using the earliest calendar month to break ties. Selecting a
month first opens that month instead. The table gives direct access to every observed pairing.
Hatching marks cells with fewer than five comparable weeks. Both monthly overviews show the
last year with a comparison if neither of the two most recent completed occurrences of that
month had a pair. A month closes with its last survey Thursday. For example, on 17 December
2026 the two completed Decembers are 2024 and 2025. The rule uses the edition’s final Thursday,
so an archived result keeps the same label.
The catalogue always compares prices at zero premium. The product view lets you change it.

## Compare months and products

The month menu counts comparable weeks for the selected product, format and matching rule.
Changing the premium affects how many of those weeks fall within budget. The monthly bars show that
fraction. A zero numerator means none qualified. A dash means no weeks qualified for comparison,
even before applying the budget. The two origins may have quotes in different weeks. In matched
mode, both formats must have complete price pairs in the same week.

When only one origin has quotes, the count covers all weeks for that month in the survey window,
including those without prices. If the current selection has no comparable weeks, the page suggests
the month with the most comparable weeks, choosing the first in calendar order on a tie. If a format
has pairs outside the common weeks, its shortcut takes priority.

The page and exports show how many survey weeks have comparable prices and which years they
represent. With independent weeks, each format has its own coverage. A single observation from an
earlier year can yield 1/1 even when recent prices are missing.

The market table includes only series with comparable weeks in the selected month. Each product
uses its own weeks. The table and monthly bars give the number of distinct years with comparable
weeks and the date of the last comparison. One week suffices to represent a year. A year still in
progress contributes only weeks in the survey window.

For example, the June table can show 25 weeks for nets even when the calendar shows only 17 weeks
shared with loose courgettes. Selecting a row opens the calendar on that product's own weeks.
When no week falls within budget, the smallest observed premium shows how far apart the prices
were at their closest. For a single week above budget, the displayed gap is the French price
minus the import price, before subtracting any accepted premium.

By default, the table lists the lowest average price difference first. It averages the weekly
differences before rounding to the nearest cent per kilogram, with half-cent ties away from zero.
Sorting uses the unrounded values. You can also sort by qualifying share, highest first, or by
name. Ties follow French alphabetical order. Products with fewer than five comparable weeks always
appear last, in alphabetical order.

## Reproduce the June example

Start the [local preview](../../CONTRIBUTING.md#local-preview) and choose **Explorer À prix mûr**.
The [example dataset](../../tests/fixtures/prices.json) contains June prices from 2021 through
2026, extracted from RNM on 22 December 2026. Other months are deliberately blank.

1. Choose **Courgette en vrac**, then **Voir les prix**. The example opens in June.
   Check **Comparer les mêmes semaines**, then
   switch from **En vrac** to **En filet de
   1 kg**. The first row below gives the results at zero premium.
2. Raise **Supplément accepté** to **0,25 €/kg**. More weeks qualify, but both formats still use
   the same 17 weeks.
3. Clear **Comparer les mêmes semaines** to include every week with both prices for the selected
   format.

| June comparison | Loose | 1 kg net |
| --- | ---: | ---: |
| Shared weeks at €0/kg | 16/17 | 3/17 |
| Shared weeks at €0.25/kg | 17/17 | 13/17 |
| Independent weeks at €0.25/kg | 18/18 | 20/25 |
| Independent weeks at €0/kg | 17/18 | 8/25 |

Run `uv run pytest -q tests/unit/test_prices.py::test_frozen_june` to check the June calculation
offline.

### Compare formats in the same week

Check **Comparer les mêmes semaines** again and leave the premium at €0.25/kg.

1. Under **Au fil des semaines**, select the week of 15 June 2023. Loose courgettes cost €2.29/kg
   for France and €2.27/kg for other origins. The two-cent gap falls within the limit. In 1 kg
   nets, the prices were €2.36/kg and €2.03/kg. The €0.33/kg gap exceeds the limit.
2. Open **Vrac et filet** and select the week of 4 June 2026. The table beneath the row shows
   French prices of €2.34/kg for loose courgettes and €2.08/kg for nets. Imports cost €2.51/kg and
   €1.89/kg respectively. The French net cost €0.26/kg less than loose French courgettes, yet only
   the loose price beat imports.
3. Open **Tableau des prix hebdomadaires** to compare that week with the rest of June for the
   selected format.
4. Choose **Partager** to link to the selected week. The **PNG** and **SVG** downloads include
   the four prices and both gaps.

The 17 shared weeks in June illustrate how the choice of comparison changes the result.

- The French price was lower for nets than for loose courgettes in four weeks.
- The French price minus the import price was lower for loose courgettes in all 17 weeks.
- The loose price was closer to its imported equivalent in six weeks. Distance to parity is the
  absolute value of the gap. A larger saving puts the price further from parity.
- The gaps had opposite signs in 13 weeks. A zero gap counts as parity and belongs to neither
  side.

The premium changes the budget test only. It leaves the signed gaps and these comparisons intact.

Missing observations can change which weeks enter the comparison. The shared sample is small, and
adjacent weeks may have similar prices. These fractions describe the observed weeks. They cannot
establish a causal effect of packaging, predict a nearby shop's price or stock, or identify harvest
dates or distance travelled.
