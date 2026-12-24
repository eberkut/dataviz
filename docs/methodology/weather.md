# How often could a walk have stayed dry?

[Dehors quand même](https://eberkut.github.io/dataviz/dehors-quand-meme/) counts days
when a rain gauge recorded no measurable rain for the full duration of a walk. A gauge
measures rain at one point. It cannot tell us whether the entire route stayed dry or
what the weather will be tomorrow.

## A fixed departure or a different one each day?

At La Rochelle–Île de Ré, the gauge recorded rain between 09:00 and 18:00 on 65 of the
140 days from 10 to 16 January in 2006–2025. On 58 of those days, a three-hour dry
interval still fit inside that window. Add the 75 entirely dry days to get 133 possible
outings.

| Choice | Departures tested each day | Days with a dry walk |
| --- | ---: | ---: |
| Always leave at 10:00 | 1 | 97 |
| Leave between 09:00 and 11:00 | 21 | 110 |
| Leave between 09:00 and 15:00 | 61 | 133 |

The [browser model](../../web/src/projects/weather/model.ts) tests departures every six
minutes. A day counts once if any allowed start works. Every walk must end by 18:00.
The detailed view marks the dry start closest to the requested time, preferring the earlier
one on a tie. A dashed outline marks a possible walk outside the allowed window. It does
not count towards the result for that window.

Each mark in the overview represents one date. Of the 140 days, 97 worked at 10:00,
13 required a shift within the hour, 23 required a larger shift and seven had no dry
three-hour window. Arrows show all directions that worked within the allowed margin.
When both directions were possible, the detailed view still picks one nearest start.
Dates with incomplete observations stay visible but count towards none of these totals.

Each point on the curve shows the result of leaving at the same time every day.
Between 09:00 and 11:00, both 10:30 and 10:36 give 98 dry walks. Switching from
10:00 to 10:30 gains four dates and loses three. Choosing a different time each day
within those same two hours adds another 12 dates. The page highlights the best fixed
time closest to the requested departure, preferring the earlier one on a tie.

The highest point on the whole curve (113 days at 14:24) falls outside that window.
Reaching 133 days requires both a wider window and knowledge of each day's rain.

### Would the same time work in another year?

The [six-site example](../../tests/fixtures/weather/manifest.json) opens at Lanvéoc. On the
same January dates, a 10:00 start gives 90 dry walks. Choosing the time separately each day
gives 103 within an hour of 10:00 and 121 across the full window.

Choosing the best of all 61 fixed starts after seeing the entire record gives 95 at 12:24. Leave out
one year, choose the earliest best time on the other 19 and count dry walks only in
the omitted year. Repeating this for each year gives 87 dry walks in total. At La
Rochelle the same check selects 14:24 every time. This tests how sensitive the result
is to the years included. It uses years on both sides of the omitted year where
available, so it cannot tell us how a forecast would perform.

Keeping the same 693 qualifying sites throughout, the chosen time varies with the
omitted year at 622 sites. Sometimes a tie breaks. Counting only the omitted dates,
the reselected time yields fewer dry walks than 10:00 at 203 sites and ties it at 47.

## A complete day

Météo-France reports
[precipitation](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-6-minutes) in
millimetres (`RR`) with a quality flag (`QRR`). See the
[field description](https://static.data.gouv.fr/resources/donnees-climatologiques-de-base-6-minutes/20260401-151040/climatologie-donnees-6-minutes-descriptif-20250604.pdf)
and [data credits](../../data/weather/README.md).

Each timestamp marks the **end** of the preceding six minutes. A walk from 10:00 to
13:00 requires 30 zero readings from 10:06 through 13:00 inclusive. The reading at
10:00 belongs to the previous interval. A positive amount counts as wet. Exact copies
of a reading count once. Conflicting records at the same station and time leave a gap.

The calculation accepts quality flags 0, 1 and 9. Missing, invalid or negative amounts and
other flags, including doubtful flag 2, leave gaps. The
[stored status codes](../../data/weather/README.md#reading-the-grid) distinguish dry and wet
intervals and preserve whether a reading received only first-level checks.

A day needs all 90 usable readings from 09:06 through 18:00, even for a shorter walk.
Changing the departure time or duration therefore keeps the same dates in the sample.
The [reducer](../../src/dataviz/pipelines/weather/observations.py) uses `Europe/Paris`
to find the UTC intervals for each local date. A fixed UTC offset would select the
wrong readings in summer.

**The results depend on first-level checks.** At La Rochelle, 12,562 of the 12,600
readings in the January example carry flag 9. Removing them leaves no complete day.
Under that stricter rule we cannot estimate the number of dry walks. The page reports
the number of flag 9 readings on complete dates and how many dates would remain without
them.

Across the 804 sites, 495,289,797 of 497,072,610 readings on complete days (99.64%)
carry flag 9. Excluding them leaves 10,554 of 5,523,029 complete site-days. No site
then meets the coverage rules for any one-day or seven-day selection. The completeness
threshold limits gaps but cannot remove bias if missing readings coincide with rain.

## Which sites have enough observations?

The [edition](../../data/snapshots.json) covers metropolitan France, including Corsica,
from 1 January 2006 to 31 December 2025. The national inventory accounts for 2,686 station
IDs across 105 groups. Overseas records use a different clock convention (`FU`). A
single conversion to local civil time would be unreliable across territories. The edition
excludes all 406 overseas IDs. Another 1,471 stations had too few complete dates at any
one location and five lacked a documented location during the period. Groups 92 and 93
have no qualifying site.

The [site screen](../../src/dataviz/pipelines/weather/qualification.py) joins each station
to the dated positions in Météo-France’s
[station histories](https://www.data.gouv.fr/datasets/informations-sur-les-stations-metadonnees).
Each position includes its start and end dates. Consecutive records form one site only
when their dates are contiguous and their coordinates and elevation agree. Days with no
active position or several active positions are unavailable. A move starts a separate
series. For example, Brest–Guipavas kept ID `29075001` when it moved on 14 December 2016.
The January example splits into 77 complete dates at the first site and 63 at the second.

For each calendar date and each seven-day period, a result requires both of the following.

- At least 80% of the expected dates are complete. Dates outside a site's operating
  period still count towards the denominator.
- Complete dates span at least ten distinct calendar years.

For 10–16 January, that means at least 112 of 140 dates. Neither Brest site qualifies.
A seven-day period starts each year the chosen date exists. It can cross New Year but
stops on 31 December 2025. Starting on 29 February gives only five periods. Starting
on 26 February includes leap day when it occurs and gives a period in every year.

The directory includes 804 sites with at least one qualifying selection. Of these, 693
qualify for 10–16 January. A filled dot on the map indicates sufficient coverage for
the selection. It says nothing about how often it rained.

### Distances

The finder measures straight-line distances from the selected
[commune or district centre](../../data/weather/places/README.md) to the dated site.
It uses the haversine formula with a radius of 6,371 km. The nearest eligible site
may have different weather from the route, especially near the coast or in mountains.

Some observations carry coordinates from a later position. In the
[24 December 2026 batch](https://github.com/eberkut/dataviz/actions/runs/51587287638),
12 retained sites had discrepancies over 1 km. In every case the archive coordinates
matched the next documented position to the nearest metre. Using the newer position at
Salon-de-Provence would put the gauge 16.1 km from Rognac instead of 15.5 km, changing
which station appears closest.

## Comparing two sites

The comparison uses only dates that are complete at **both** sites. The map and list
apply the same coverage rule to these shared dates when choosing a second station.
For the January example, La Rochelle has 140 complete days and Paris–Montsouris has 136.
Recalculating both on the same 136 dates changes the La Rochelle counts.

| Site on shared dates | 10:00 | 09:00–11:00 | 09:00–15:00 |
| --- | ---: | ---: | ---: |
| La Rochelle–Île de Ré | 95 | 108 | 129 |
| Paris–Montsouris | 108 | 118 | 129 |

The two totals of 129 include 123 dates when a walk was possible at both sites.
On 116 dates at least one six-minute departure worked for both. The other seven
required different starts. On 16 January 2008, for example, the last possible start
in Paris was 13:06 and the first in La Rochelle was 13:12. These counts use the entire
09:00–15:00 range, regardless of the selected margin.

Two sites can qualify individually but have too few dates in common. Pleyber-Christ and
Île-de-Bréhat share 111 of the 140 January dates. The page shows the sample sizes and
withholds the comparison.

### Reading a shared link

The
[January comparison](https://eberkut.github.io/dataviz/dehors-quand-meme/?station=17300009&comparer=75114001&date=01-10&jours=7&duree=180&depart=10-00&flex=60&edition=2006-2025)
uses `station` and `comparer` for the two site IDs. A suffix can identify the year or date when a
position became active. The `edition` identifies the reporting period. New links also
include the weather manifest’s full SHA-256 digest in `revision`. Images show its first
12 characters. If the manifest changes within the same period, the page warns readers
and uses the current observations. Older links without a digest cannot detect a revision.

- `date=01-10&jours=7` selects 10–16 January each year. Use `jours=1` for a single day.
- `duree=180&depart=10-00&flex=60` means 180 minutes of walking with a start up to
  60 minutes either side of 10:00 local time. Add `retard=1` to allow only the requested
  time or later starts. Use `flex=any` for any start that fits between 09:00 and 18:00.
- `jour=2016-01-11` selects that date in the detailed view.

## Reference window

The [refresh workflow](../runbooks/weather.md) also checks the January example on the
[full station grids](../../schemas/weather-group.json) before separating locations.
These values test the reducer. In particular, the combined Brest series cannot supply
a result for a single site.

| Station ID | Complete days | Fixed | Within an hour | Any start |
| --- | ---: | ---: | ---: | ---: |
| Brest–Guipavas `29075001` | 140 | 85 | 99 | 120 |
| Paris–Montsouris `75114001` | 136 | 108 | 118 | 129 |

Python uses cumulative wet counts. An independent
[Chromium check](../../web/tests/weather-reference.ts) verifies the compressed bytes and
tests every candidate window directly in the Paris, Cayenne and Tokyo browser time zones.
