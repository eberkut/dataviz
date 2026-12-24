# Rainfall at six sites in Brittany, 2006–2025

Météo-France supplies the
[six-minute precipitation records](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-6-minutes)
and [station histories](https://www.data.gouv.fr/datasets/informations-sur-les-stations-metadonnees)
under the [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
Both were retrieved on 23 December 2026. The [manifest](manifest.json) records the resource IDs
and SHA-256 digests of the eight source archives and the station file, plus the hashes of the
reduced station grids and the six daytime files. This local study covers five station IDs in
Finistère and Côtes-d’Armor. It has no national coverage claim.

## Which site recorded the rain?

The station histories give one location for Lanvéoc throughout the period. Its longitude differs
by about 25 metres from the coordinate in the observations. Both sources give an elevation of
81 metres. The manifest uses the coordinates and inclusive dates from the station histories,
clipped to the twenty years studied.

Brest–Guipavas kept station ID `29075001` when the station moved on 14 December 2016.
Its observations list only the later coordinates. The two grids use the dates in the station
history to keep the locations separate. For 10–16 January, the first site covers 77 of 140 days
and the second covers 63. Neither reaches the 112 complete days required for an estimate.

## Read the grids

Each file is a gzip stream containing 657,450 unsigned bytes in date order from 1 January 2006
through 31 December 2025, including leap days. Each day has 90 six-minute intervals ending at
09:06 through 18:00 in `Europe/Paris`. The conversion from UTC takes place before compression.
The byte at index `90 × day + slot` uses zero-based offsets. A departure at 10:00 starts at
slot 10. A three-hour walk uses slots 10 through 39 inclusive.

Zero means there is no usable reading for that site and interval, including dates outside
the site's recorded period. Bytes 1 and 2 mean dry and wet with quality flag 0 or 1. Bytes
3 and 4 mean dry and wet with flag 9 (first-level checks only). See the
[observation rules](../../../docs/methodology/weather.md#a-complete-day) and the
[manifest schema](../../../schemas/weather-study.json).

## Verify and reproduce

From the repository root, run `uv run --locked python -m dataviz.pipelines.weather check-study`
to check the local manifest, digests, lengths, byte values and date boundaries.
Run `uv run --locked pytest tests/integration/test_weather_study.py` to check the January
results, daylight saving transitions and handling of the Brest move.

To reproduce the files, supply the reduced UTC group reports and station files for groups
`22` and `29` from the [national run](https://github.com/eberkut/dataviz/actions/runs/51329590796)
along with the corresponding station history file. The original run artifacts can expire.
Current downloads can differ from the pinned sources. Keep the inputs together if the
transformation must be replayed.

```sh
uv run --locked python -m dataviz.pipelines.weather replay-study \
  --groups .local/weather/groups \
  --metadata .local/weather/fiches.json \
  --output .local/weather/replay-study
```

The command checks the dated positions and source fingerprints, selects the local daytime
intervals and writes each file only if its compressed bytes match the manifest. The six files
here remain sufficient to recalculate the study without the larger archives.
