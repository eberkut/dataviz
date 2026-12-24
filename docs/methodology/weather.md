# Six-minute rainfall observations

A three-hour walk starting at 10:00 is dry if all 30 readings from 10:06 through 13:00
show zero rain. The observation at 10:00 belongs to the previous interval. A missing reading
cannot establish that an interval was dry.

The [coverage workflow](../runbooks/weather.md) measures whether the observations support
comparisons. It does not publish a map or rank locations.

## Sources and scope

Météo-France supplies the
[six-minute observations](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-6-minutes),
[hourly observations](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires)
and [SYNOP archive](https://www.data.gouv.fr/datasets/archive-synop-omm/) under the
[Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
The checks below use data retrieved on 23 December 2026. A later download can include revisions.

For 2006–2025 the six-minute catalogue listed 419 compressed CSV files in 105 groups,
8,299,302,362 bytes in all. Group `20` covers Corsica. Group `93` has no file for 2010–2019.
Keep the gap in the denominator. The catalogue also includes a field dictionary and a PDF,
which supply no observations. The inventory records catalogue checksums separately from the
SHA-256 of each downloaded file. Check the latter when comparing runs.

## Where do the observations stop?

The [national run](https://github.com/eberkut/dataviz/actions/runs/51329590796) covered all
105 groups. A listed file does not guarantee usable observations. Group `93` had no usable
readings from 2008 through 2020, three years more than the missing decade. Group `92` had
all four files but eight empty years. Only 2010, 2012 and 2019 contributed usable readings in
its 2010–2019 file (1,020, 22,140 and 2,999 respectively).

Compare each file's total rows, rows inside the study period and usable rows before duplicate
handling. The group report counts usable station intervals after this step. An empty month
has no usable readings. A partial month has some, but no station covers every interval.
The recent-gap flag means no single station covers 80% of the final year's intervals.
These diagnostics include nights and use the source clock.

## A complete day

The [station format](../../schemas/weather.json) uses 240 six-minute slots per day, including leap
days. The source clock determines the grid. For metropolitan France, convert 09:00–18:00 in
`Europe/Paris` to UTC on each date before indexing the grid. A fixed UTC offset would select the
wrong readings in summer.

The
[field description](https://static.data.gouv.fr/resources/donnees-climatologiques-de-base-6-minutes/20260401-151040/climatologie-donnees-6-minutes-descriptif-20250604.pdf)
gives rainfall (`RR`) in millimetres and a quality flag (`QRR`). The reducer counts exact duplicates
once and quarantines conflicting records at the same station and time.

| Stored byte | Observation |
| --- | --- |
| 0 | Missing, conflicting, negative, invalid or unsupported quality, including doubtful flag 2 |
| 1, 2 | Dry, wet respectively, quality 0 or 1 |
| 3, 4 | Dry, wet respectively, quality 9 (first-level checks only) |

A positive amount counts as wet. All 90 intervals must be usable, even if the walk covers
only part of the day. This keeps the sample fixed when changing departure times. Quality 9
dominates the archive. Across the 29 stations in Finistère and Paris, including it yields
142,485 complete station-days. Restricting observations to quality 0 or 1 leaves only 237.
The reports include both counts and the number of provisional readings per station.

The initial coverage threshold is at least ten distinct years with observations on complete
days and at least 80% of all expected days complete. This is a screening rule for this analysis.
Reapply it to the selected calendar period and the common dates of any two stations before
presenting a comparison. Check location histories separately before combining measurements
across a station move.

Of 2,280 metropolitan station IDs, 895 met the full-period screen. Among the 869 meeting
it for 10–16 January, ten failed the full-period screen. Screening the entire period first
would lose them. Of 377,146 possible January pairs, 22,845 had fewer than 112 shared complete
days. These counts precede location checks. A selection of 29 February alone contains five
dates in twenty years and cannot meet the ten-year minimum. Widen the date range when support
is insufficient. A missing estimate says nothing about whether a walk was possible.

### Reference window

From 10 to 16 January inclusive, each year contributes seven potential days. For each
eligible day try the fixed 10:00 departure, then all 21 starts between 09:00 and 11:00,
then all 61 starts between 09:00 and 15:00. Count a day once if any allowed start works.

| Station | Eligible days | Fixed | Within an hour | Any start |
| --- | ---: | ---: | ---: | ---: |
| Brest–Guipavas `29075001` | 140 | 85 | 99 | 120 |
| Paris `75114001` | 136 | 108 | 118 | 129 |
| Brest–Guipavas on shared dates | 136 | 82 | 96 | 116 |
| Paris on shared dates | 136 | 108 | 118 | 129 |

**Neither station has a complete day in this window under the stricter quality rule.**
Of the 12,600 expected intervals per station, only 12 at Brest and 64 at Paris have quality
0 or 1. The strict denominator is zero. There is no estimate of dry days under that rule.

Python uses cumulative wet counts. An independent
[Chromium check](../../web/tests/weather-reference.ts) verifies the compressed bytes and
tests every candidate window directly in the Paris, Cayenne and Tokyo browser time zones.

## Which interval does a timestamp describe?

The [alignment checks](../../src/dataviz/pipelines/weather/alignment.py) compare positive
hourly totals (`RR1`) in 2020–2024 with the sum of ten six-minute amounts. For the hour
ending at 08:00, compare 07:06–08:00 with 07:00–07:54. Require all eleven timestamps once
on the accepted quality flags, so both interpretations use the same wet hours.

| Station | Hours | Interval end matches | Interval start matches |
| --- | ---: | ---: | ---: |
| Brest–Guipavas | 6,717 | 6,716 | 4,239 |
| Quimper | 6,180 | 6,180 | 3,771 |
| Cayenne–Matoury | 7,897 | 7,897 | 4,170 |
| Saint-Georges | 7,601 | 7,601 | 4,059 |

The single disagreement under the interval-end interpretation occurred at Brest on
2 November 2023 at 08:00 UTC. The hourly amount was 0.5 mm (quality 1). The six-minute
series reported 0.2 mm at 07:12 and 08:00 and zero otherwise (quality 9), totalling 0.4 mm.
Both series indicate rain. The reason for the difference is unknown.

### When do the records disagree about rain?

The [second check](../runbooks/weather.md#cross-check-the-clocks-and-rainfall) includes zero
hours. It requires the ten distinct six-minute ends for each hour, with flags 0, 1 or 9. It
does not require the preceding hour's final reading. The 2020–2024 files for groups `29` and
`973` give the following counts across all stations.

| Hourly flags | Usable hourly records | Paired hours | Different amounts | Wet only at six minutes | Wet only at one hour |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0, 1 | 1,966,777 | 1,734,933 | 71 | 14 | 11 |
| 0, 1, 9 | 1,973,069 | 1,741,213 | 299 | 24 | 23 |

Of the 47 wet/dry disagreements in the wider sample, 28 came from station `97312009`.
The two series can share instruments and processing. This consistency check cannot tell us
which record is correct.

In Finistère, 34,373 station-days had all nine daytime hours available in both series with
hourly flags 0 or 1. For 10:00–13:00 local time, the six-minute series gave 25,870 dry walks
and the hourly series 25,872. Both differences were wet only at six minutes. At Quimper on
22 August 2023, 0.2 mm at 10:24 (flag 9) changed the result. At Brest on 21 August, a similar
0.2 mm at 17:30 affected a later hour and left the morning walk unchanged. Allowing a total
of up to 0.1 mm over the three hours left both walk counts unchanged in this sample. The main
analysis uses exact zero. It means no measurable rain at the gauge and cannot establish
conditions along a route.

## Which site did the station represent?

The reducer records successive runs of the same name, coordinates and elevation. A return to a
previous position starts another run. Its first and last slots bound the available rows, even
when intervening readings are missing. Review label changes, position changes and conflicting
locations at the same slot separately.

Compare each station ID with the dated positions in Météo-France's
[station records](https://www.data.gouv.fr/datasets/informations-sur-les-stations-metadonnees)
(`fiches.json` and `fiches_type5.json`). Use the start and end dates inclusively. Of the 895
full-period candidates, 224 had complete days at multiple recorded positions. A change at an
archive boundary can also reflect a metadata revision.

| Station | Six-minute file change | New position starts in station records |
| --- | --- | --- |
| Lanmeur `29113001` | 1 January 2020, elevation 57 to 53 m | 2 June 2026 |
| Maripasoula `97353001` | 1 January 2025, about 2.1 km apart | 10 December 2026 |

Neither station qualified for comparison. Withhold dates without a unique documented position
and investigate discrepancies before assigning observations to a site. At Neuvic `19148001`,
10–16 January 2021 falls in a gap in the position history. Excluding those seven days leaves
105 of 140, below the January threshold. A station passing the coverage screen still needs a
site review.

## Overseas clocks

Both catalogues distinguish UTC in metropolitan France from *FU* overseas. Agreement between two
files using FU cannot determine a UTC offset. The independent check pairs hourly air temperatures
with
[SYNOP measurements in UTC](https://static.data.gouv.fr/resources/archive-synop-omm/20260422-141723/observations-descriptif-technique-donnees-synop-omm-20260420.pdf)
at identical coordinates in January and July 2024. For each station and month, count exact
temperature matches after converting kelvin to Celsius and shifting UTC by each whole hour from −12
to +14. Retain the two highest counts to inspect ties and weak matches.

| Group | Observed FU minus UTC at matched sites |
| --- | --- |
| 971, 972 | −4 h |
| 973 | −3 h |
| 974 | +4 h |
| 975 | −4 h in both months |
| 984 | +3, +4, +5 or +9 h depending on station |
| 985 | +3 h |
| 986, 987, 988 | No matching coordinates with comparable observations |

At Cayenne–Matoury, −3 h reproduced all 496 temperatures across the two months. The
runner-up matched 25 of 248 in January and 20 of 248 in July.

For the three groups without matches, a second check uses January and July 2024 SYNOP
reports from the [NOAA Integrated Surface Database](https://registry.opendata.aws/noaa-isd/).
Pair stations by name and location using the
[station inventory](https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv). Keep FM-12
reports with non-missing temperature in tenths of a degree Celsius and quality 1 or 5.
Test shifts in half-hour increments, counting only coincident observations.

| Site | Station | NOAA identifier | Observed FU minus UTC | Matches |
| --- | --- | --- | --- | ---: |
| Hihifo | 98613001 | 91753099999 | +12 h | 489/489 |
| Faaa | 98715002 | 91938099999 | −10 h | 485/485 |
| Hiva Oa | 98723001 | 91925099999 | −10 h | 1,433/1,433 |
| Mangareva | 98719005 | 91948099999 | −10 h | 1,404/1,405 |
| La Tontouta | 98821001 | 91590099999 | +11 h | 426/426 |

**The archive clock can differ from civil time.** On 15 January and 15 July 2024 the
[IANA time zones](https://www.iana.org/time-zones) for the Marquesas and Gambier Islands
give UTC−09:30 and UTC−09:00 respectively. The hourly records at Hiva Oa and Mangareva
match UTC−10:00. Where both sources have only whole-hour samples, a half-hour shift
provides no coincident records.

Two months cannot establish a clock history. The tests concern hourly observations, and
only the rainfall check also compares six-minute records. Keep overseas grids on their
original clock and withhold local-day estimates until the station-specific conversion and
interval alignment are verified over the observation period.

## A fixed departure or a different one each day?

The [Brittany study](../../data/weather/study/README.md) uses dated station locations. At
Lanvéoc, all 140 days from 10 to 16 January in 2006–2025 have 90 usable daytime readings.
For a three-hour walk, test the 61 starts from 09:00 to 15:00 at six-minute intervals.

| Choice | Days without measurable rain during the walk |
| --- | ---: |
| Always leave at 10:00 | 90 |
| Choose one fixed departure with the highest count, 12:24 | 95 |
| Leave between 10:00 and 11:00 | 97 |
| Leave between 09:00 and 11:00 | 103 |
| Choose any departure separately for each day | 121 |

Switching from 10:00 to 12:24 gains 20 dates and loses 15. Both the best fixed departure and
the moving windows use hindsight. The latter can exploit different breaks in the rain every
day. Neither tells a walker what to expect tomorrow or away from the gauge.

The timing grid matters. On 15 January 2008 the last feasible start was 09:30. On 16 January
2023 the only feasible start was 11:06. Sampling on the hour would miss that opportunity.
Of the 12,600 readings, 12,580 carried quality flag 9. Excluding them leaves no complete date.

The [browser model](../../web/src/projects/weather/model.ts) examines every valid start.
It marks the one nearest the requested time, preferring the earlier start on a tie. Limiting
the choice to later departures excludes earlier starts even if they are closer. A dashed
outline in the detail shows a possible start outside the allowed window. It does not count
towards the flexible result.

A seven-day period begins on the requested calendar date each year it exists. It can cross
New Year but stops on 31 December 2025. Choosing 29 February as the start yields only five
periods. Use 26 February as the start to compare the surrounding week every year. Each site
must have usable records on at least 80% of the dates across at least ten distinct years.
For example, Pleyber-Christ and Île-de-Bréhat each qualify in January but share only 111
of the 140 dates. Withhold their comparison because the minimum is 112.
