# The Last Byte data

[bytes.json](bytes.json) contains the observations and specifications for the October 2026 edition.
The [manifest](manifest.json) records the source URLs, dates, sizes and SHA-256 digests.
See the [schema](../../schemas/bytes.json), [method](../../docs/methodology/bytes.md)
and [replay instructions](../../docs/runbooks/bytes.md).

## Network tests

Each key in `places` identifies a country or territory in
[M-Lab Monthly Stats](https://www.measurementlab.net/data/monthly-stats/). Twelve entries run
from November 2025 to October 2026. A missing month is `null`. Each reported month contains
three integers in this order.

1. Number of download tests.
2. Median download speed in bits per second. Divide by 1,000,000 for Mbps.
3. Median of the minimum round-trip time in each test, in microseconds. Divide by 1,000 for ms.

The two medians describe separate distributions. They can come from different tests.
The download includes all 2,858 monthly records across 246 places, including places below the
interactive comparison’s monthly minimum. M-Lab releases the statistics under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

## Storage devices

[hardware.json](hardware.json) identifies the source documents and tables for each device.
The download retains the 19 specifications under `hardware`. Match each `id` to the corresponding
entry in `devices` in the source file. Look up each source key in the top-level `sources` object.

| Field | Unit and scope |
| --- | --- |
| `gb` | Decimal gigabytes of native capacity |
| `rate` | Maximum native or sequential read rate in MB/s |
| `length`, `thickness`, `tracks` | Tape length in metres, thickness in micrometres and count of data tracks |
| `load`, `position` | Nominal load time and average positioning time from the load point in seconds |
| `standby` | Typical time to return from standby to ready in seconds |

An omitted field supplies no measurement. The hard drive rates apply at the outer diameter.
A full read at those rates gives an optimistic estimate. IBM, Fujifilm, Samsung and Seagate
published the specifications under different test conditions. Their manuals and illustrations
remain with their respective publishers.
