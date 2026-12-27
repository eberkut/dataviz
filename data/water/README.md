# À contre-courant data

[water.json](water.json) contains 3,084 monthly pairs of simulated withdrawals and consumption
for 40 basins in metropolitan France. France Stratégie used actual weather for 2020, a dry year.
The [manifest](manifest.json) records the source, dates, units and SHA-256 digests.
The [schema](../../schemas/water.json) describes the download.

## Read a basin

Look up a workbook name under `basins`. Each basin has seven entries in this order, preserving
the source spellings.

1. Canaux
2. Elevage
3. Energie
4. Industrie
5. Irrigation
6. Résidentiel
7. Tertiaire

Each reported entry holds twelve pairs from January through December. Each pair gives withdrawals
then consumption in units of 10,000 m³. Divide each integer by 100 for millions of cubic metres.
For example, the seventh pair for canals in Corse is `[10,0]`, or 100,000 m³ withdrawn and
zero consumed. The energy entry in Corse is `null`. The workbook supplies no energy record for
that basin. Preserve this distinction when aggregating the 257 reported basin and use combinations.

There is no national row. Sum each basin once for metropolitan totals. See the
[method](../../docs/methodology/water.md) for seasonal comparisons and the
[runbook](../../docs/runbooks/water.md) for reconstruction.

## Source and reuse

France Stratégie, [La demande en eau. Prospective territorialisée à l’horizon 2050][study],
[detailed workbook][workbook], modified 11 February 2025 according to the workbook metadata,
retrieved 27 December 2026. This extract pairs column D of *Prélèvements* and *Consommations*
by basin, use and month and rescales the figures to integers. It excludes the 2050 scenarios.
The comparisons and interpretation are the author’s.

[CADA][cada] describes the general right to reuse public information, subject to exceptions.
The publisher’s footer cites the [Licence Ouverte 2.0][licence] subject to third-party rights.
Its [legal notice][terms] also describes prior authorization for web reproduction. The study
page gives no separate licence for this workbook. Verify the basis for redistributing the
numerical extract before publication. Link to the publisher for the original workbook and retain
the source, modification date and description of changes.

[study]: https://www.strategie-plan.gouv.fr/publications/demande-eau-prospective-territorialisee-lhorizon-2050
[workbook]: https://www.strategie-plan.gouv.fr/files/2025-02/Prelevements%20et%20Consommations_Publication.xlsx
[licence]: https://github.com/etalab/licence-ouverte/blob/master/LO.md
[terms]: https://www.strategie-plan.gouv.fr/mentions-legales
[cada]: https://www.cada.fr/particulier/le-document-est-il-librement-reutilisable
