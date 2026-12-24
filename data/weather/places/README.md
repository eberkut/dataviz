# Commune and postcode search

The station finder uses the 2026 edition of
[API Découpage administratif](https://www.data.gouv.fr/dataservices/api-decoupage-administratif-api-geo).
The [builder](../../../src/dataviz/pipelines/weather/places.py) uses a single national response
retrieved on 24 December 2026. Its SHA-256 is
`1360c23593d231ef14f27421490ac0a3f8e60db04b01d1dd6b2ac58c08ee0f90`.
The browser searches the index without sending a place name or postcode to the API.

## Rebuild the index

The [weather runbook](../../../docs/runbooks/weather.md#rebuild-the-commune-index) describes
how to reproduce or update the index. The reviewed index contains 1,754,096 bytes and has SHA-256
`2e5b26e735ac3c026656f504363fa2c996d2f63b9c509acb76573fbf7df84fca`.

## Interpret a match

Each UTF-8 JSON row contains the INSEE code, name, postcodes and WGS 84 longitude and latitude.
For example, `["29120","Lanvéoc",["29160"],-4.4434,48.2764]`. The API
[derives the centre from the boundary](https://github.com/datagouv/api-geo/blob/master/build/communes.js).
Distances from this point can differ substantially from those at a particular address or trail.
An entry in the index says nothing about local rainfall coverage.

The response contains 34,969 current place records and 45 municipal districts, with 6,310
distinct postcodes. It includes 223 overseas entries. Use the INSEE code to distinguish matches.

- Crozon and Lanvéoc share `29160`. Nine places are named Saint-Pierre.
- The citywide entries for Paris, Lyon and Marseille remain available by name. Their postcodes
  point to the districts. Both `75016` and `75116` locate the 16th arrondissement of Paris.
- Five districts in the French Southern and Antarctic Lands have no postcode in the source.
- Keep codes as strings to preserve leading zeroes and Corsican prefixes `2A` and `2B`.

## Sources and reuse

[Découpage administratif](https://github.com/datagouv/decoupage-administratif) combines INSEE's
geographic codes with
[La Poste's postcodes](https://www.data.gouv.fr/datasets/base-officielle-des-codes-postaux) under
the [Licence Ouverte](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). The centres use
[Contours administratifs](https://www.data.gouv.fr/datasets/contours-administratifs), including IGN
and OpenStreetMap contributors. Keep the derived index separate from the rainfall data. When
publishing it, credit the sources and edition, link to the
[Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) and make the index
available under that licence.
