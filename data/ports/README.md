# Running Empty data

[ports.json](ports.json) contains quarterly container traffic for 235 statistical ports from
2017 to 2025. The [manifest](manifest.json) records the source URLs, dates, SHA-256 digests
and exclusions. The [schema](../../schemas/ports.json) describes the download.

## Read a port record

Find a reporting `code` in `ports`, then a calendar year under `years`. A port can cover several
terminals or harbours. The `name` field uses the latest English label for that code.
Each year contains four arrays in quarter order. Each array gives, in twenty-foot equivalent
units (TEU), total arrivals, empty arrivals, total departures and empty departures.

For example, the first quarter of 2025 at Alicante (`ES_2ESALC`) is
`[24201,15336,24858,5781]`. Of the 24,201 TEU unloaded, 15,336 were empty. The total already
includes those empties.

An absent year means the port lacked a complete, usable record. A zero is a reported count.
The file includes HaminaKotka (`FI_0FI002`) for verification. The
[method](../../docs/methodology/ports.md) explains why the comparisons exclude it.

## Source and reuse

Eurostat, *Volume of containers transported to/from main ports*, quarterly tables accessed
on 25 December 2026. Each link opens the table for the indicated years.

- [2017–2018](https://ec.europa.eu/eurostat/databrowser/view/mar_go_qm_c2018/default/table?lang=en)
- [2019–2020](https://ec.europa.eu/eurostat/databrowser/view/mar_go_qm_c2020/default/table?lang=en)
- [2021–2022](https://ec.europa.eu/eurostat/databrowser/view/mar_go_qm_c2022/default/table?lang=en)
- [2023–2024](https://ec.europa.eu/eurostat/databrowser/view/mar_go_qm_c2024/default/table?lang=en)
- [2025–2026](https://ec.europa.eu/eurostat/databrowser/view/mar_go_qm_c2026/default/table?lang=en)
  (2025 only)

The author selected complete years, combined the tables and calculated the shares and
comparisons. Eurostat is not responsible for the calculations or their interpretation.
Credit Eurostat and identify changes when reusing the data. The
[reuse conditions](https://ec.europa.eu/eurostat/help/copyright-notice) restrict commercial
reuse of data for countries outside the EU, EFTA and official EU acceding and candidate
countries. Check that restriction before reusing the UK records commercially.

See the [maritime metadata](https://ec.europa.eu/eurostat/cache/metadata/en/mar_esms.htm)
for reporting rules and the [runbook](../../docs/runbooks/ports.md) to reproduce an edition.
