# Station locator boundaries

[Contours administratifs](https://www.data.gouv.fr/datasets/contours-administratifs) from
data.gouv.fr supplies the
[2026 regional outlines at 100 m](https://contours-administratifs.s3.rbx.io.cloud.ovh.net/2026/geojson/regions-100m.geojson.gz).
The file was published on 4 May 2026 and retrieved on 24 December 2026. The gzip archive is
unchanged and remains under the
[Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

The publisher credits [IGN Admin Express](https://geoservices.ign.fr/adminexpress),
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and the geographic
authorities of French Polynesia and New Caledonia. See the catalogue for the source of each
territory. The [rainfall records](../README.md) are a separate dataset.

The [weather runbook](../../../docs/runbooks/weather.md#verify-the-regional-outlines) describes
how to verify the compressed file. Its SHA-256 is
`52ec7200994624753908c9cc1f7dd88d090abddb348c7e757d1eb60190f3bc74`.

The archive has 26 features. The [locator](../../../web/src/projects/weather/locator.ts) displays
the 13 metropolitan regions, including Corsica. The 1 km file omits Île-de-Bréhat. The map uses the
dated station coordinates even when a simplified coastline misses a site. Never use these outlines
to assign a station to a commune or to infer where it rained.
