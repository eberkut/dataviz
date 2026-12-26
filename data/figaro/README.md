# The Second Label data

[figaro.json](figaro.json) contains 729 modelled accounts from Eurostat's 2026 FIGARO release.
Find a year (2022–2024), industry and EU producer under `accounts`. For example,
`accounts["2024"]["C29"]["AT"]` describes Austrian motor vehicles, trailers and semi-trailers.
The [schema](../../schemas/figaro.json) lists the accepted codes.

| Field | Meaning |
| --- | --- |
| `outputBn` | Annual output of the producer's industry in billions of current euros |
| `va` | Gross value added by origin across all production rounds, in euros per €100 of final demand at basic prices |
| `direct` | Producer's direct value added, already included in its home entry in `va` |
| `tax` | Taxes less subsidies on products across all rounds, in the same units as `va` |

The 50 entries in `va` cover 49 named economies and the rest of the world (`WRL_REST`).
Add these entries and `tax` to recover €100. Subtract `direct` from the home entry to find
the contribution of home suppliers. See the [worked examples](../../docs/methodology/figaro.md).

## Source and reuse

Eurostat, [FIGARO industry-by-industry input-output table][table] (`naio_10_fcp_ii4`),
2026 edition, accessed on 26 December 2026. The [manifest](manifest.json) records the
download URLs, sizes and SHA-256 digests of the compressed table, [metadata][metadata]
and derived dataset. Follow the [runbook](../../docs/runbooks/figaro.md) for reproduction.

The author modelled demand for nine industries in the EU27 and calculated contributions
and rankings. Eurostat is not responsible for these calculations or their interpretation.
Credit Eurostat and identify changes when reusing the data. The [reuse conditions][terms]
restrict commercial reuse of data for countries outside the EU, EFTA and official EU
acceding and candidate countries. Even an EU producer's account includes such origins.

[table]: https://ec.europa.eu/eurostat/databrowser/view/naio_10_fcp_ii4/default/table?lang=en
[metadata]: https://ec.europa.eu/eurostat/cache/metadata/en/naio_10_fcp_esms.htm
[terms]: https://ec.europa.eu/eurostat/help/copyright-notice
