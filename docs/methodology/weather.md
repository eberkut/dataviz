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
