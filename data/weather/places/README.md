# Commune and postcode search

The station finder uses the 2026 edition of
[API Découpage administratif](https://www.data.gouv.fr/dataservices/api-decoupage-administratif-api-geo).
One national download supplies the index. The browser can search it without sending a place name
or postcode to the API.

## Rebuild the index

Run these commands from the repository root with the
[project tools](../../../CONTRIBUTING.md#local-preview) and curl. Keep the downloaded response
for offline replays. Only the first two commands prepare and download the source.

```sh
mkdir -p .local/weather
curl --fail --max-filesize 5000000 --output .local/weather/all-places-source.json \
  'https://geo.api.gouv.fr/2026/communes?type=commune-actuelle,arrondissement-municipal&fields=nom,code,codesPostaux,centre,codeParent'
uv run --locked python -m dataviz.pipelines.weather.places
sha256sum .local/weather/places.json
```

The [builder](../../../src/dataviz/pipelines/weather/places.py) checks the source SHA-256
against the response retrieved on 24 December 2026. A mismatch leaves the existing index in
place. Compare the identifiers, names, postcodes and centres against the retained response
before updating the digest. The reviewed index contains 1,754,096 bytes and has SHA-256
`2e5b26e735ac3c026656f504363fa2c996d2f63b9c509acb76573fbf7df84fca`.

For an approved update, replace `data/weather/places/places.json` with the reviewed output
and update its digest in [assets.py](../../../src/dataviz/pipelines/weather/assets.py).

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
