# Rainfall observations for Dehors quand même

The [active edition](../snapshots.json) covers metropolitan France, including Corsica,
from 1 January 2006 through 31 December 2025. It contains 804 dated station sites.
A site enters the directory if at least one calendar selection meets the
[coverage rule](../../docs/methodology/weather.md#which-sites-have-enough-observations).
The number of usable sites changes with the dates chosen by the reader.

## Sources and reuse

Météo-France supplies the
[six-minute precipitation observations](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-6-minutes)
and [station histories](https://www.data.gouv.fr/datasets/informations-sur-les-stations-metadonnees)
under the [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). The
production observations were retrieved on 24 December 2026 and the two station catalogues,
`fiches.json` and `fiches_type5.json`, on 23 December 2026. The
[six-site fixture](../../tests/fixtures/weather/manifest.json) uses observations and histories
retrieved on 23 December 2026. Its manifest records the original resource IDs and file digests.
Credit Météo-France and include the date of the data when reusing the derived records.

The [commune index](places/README.md) provides search names, postcodes and centres.
The [regional outlines](locator/README.md) have separate attribution and licensing terms.

## Files

- [positions.json](positions.json) records station names and dated locations. Each position
  includes dates clipped to the edition, latitude, longitude and elevation. The extract retains
  gaps and moves. A null record means neither reviewed catalogue listed that station.
- The selected [manifest](../snapshots.json) identifies the source files, site locations,
  exclusions, annual files and browser files. Its [schema](../../schemas/weather.json)
  describes the edition.
- Each `snapshot/<year>.<sha256>.gz` contains the local daytime readings for all sites.
  A byte describes a six-minute interval ending at the timestamp.

## Reading the grid

Each annual gzip file contains one block per site in ascending order of site ID.
Each block contains 90 bytes per local day from
1 January to 31 December, including leap day. The browser receives one gzip file per
selected site. After decompression, its 657,450 bytes cover all 7,305 days. For each day,
byte 0 represents 09:00–09:06 and byte 89 represents 17:54–18:00. Missing observations
and dates outside the site's recorded period retain their slots with value zero.

| Stored byte | Observation |
| --- | --- |
| 0 | Missing, conflicting, negative, invalid or unsupported quality, including doubtful flag 2 |
| 1, 2 | Dry, wet respectively, quality 0 or 1 |
| 3, 4 | Dry, wet respectively, quality 9 (first-level checks only) |

Read the [complete-day rule](../../docs/methodology/weather.md#a-complete-day) before
counting dry intervals. A single missing reading can exclude an entire day.

Use the [weather runbook](../../docs/runbooks/weather.md) to review source revisions,
rebuild a candidate and compare it with the selected edition. The regular site build
requires no weather downloads.
