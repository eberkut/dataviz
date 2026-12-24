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
under the [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
The production observations were retrieved on 24 December 2026 and the histories on
23 December. The [six-site fixture](../../tests/fixtures/weather/manifest.json) uses
observations and histories retrieved on 23 December 2026. Its manifest records the
original resource IDs and file digests.
Credit Météo-France and include the date of the data when reusing the derived records.

The [commune index](places/README.md) provides search names, postcodes and centres.
The [regional outlines](locator/README.md) have separate attribution and licensing terms.

## Files

- `positions.json` records dated locations for the station roster. It retains gaps and moves.
- The selected [manifest](../snapshots.json) identifies the source files, site locations,
  exclusions, yearly chunks and browser files. Its [schema](../../schemas/weather.json)
  describes the edition.
- Each file below `snapshot/` for a geographic group and year contains the local daytime
  readings in site order. A byte describes a six-minute interval ending at the timestamp.
  See the [status codes](../../docs/methodology/weather.md#a-complete-day).

Within a group, sort the site IDs in ascending order. Each annual gzip file contains
one block per site in that order. Each block contains 90 bytes per local day from
1 January to 31 December, including leap day. The browser receives one gzip file per
selected site. After decompression, its 657,450 bytes cover all 7,305 days. For each day,
byte 0 represents 09:00–09:06 and byte 89 represents 17:54–18:00. Missing observations
and dates outside the site's recorded period retain their slots with value zero.

Use the [weather runbook](../../docs/runbooks/weather.md) to review source revisions,
rebuild a candidate and compare it with the selected edition. The regular site build
requires no weather downloads.
