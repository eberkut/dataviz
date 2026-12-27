# How long until the last byte arrives?

[The Last Byte](https://eberkut.github.io/dataviz/the-last-byte/) separates time spent
waiting to start from time spent moving data. Change the number of requests, give two
drives the same file or see how much of each drive you can cover before the clock runs out.

The October 2026 edition includes a year of measured download summaries and a separate
[catalogue of 19 devices](../../data/bytes/hardware.json) with manufacturer specifications.
The network examples use assumed connections. The storage examples calculate optimistic
times for particular products. All units are decimal. A megabyte contains eight megabits,
so a 1,000 Mbps link can carry at most 125 MB/s.

## Same bytes

Each request needs the previous answer. On an established connection, add one round trip
per request to the time needed to transfer the entire payload.

```text
elapsed ms = 8,000 × payload in MB / rate in Mbps + requests × round trip in ms
```

For 10 MB, connection A needs 800 ms to transfer the data at 100 Mbps. B needs only
80 ms at 1,000 Mbps. Each round trip takes 10 ms on A and 80 ms on B.

| Requests | A | B | First to finish |
| ---: | ---: | ---: | --- |
| 1 | 810 ms | 160 ms | B by 650 ms |
| 10 | 900 ms | 880 ms | B by 20 ms |
| 11 | 910 ms | 960 ms | A by 50 ms |

B saves 720 ms on the transfer and loses 70 ms on each round trip. Divide 720 by 70
to find the boundary between ten and eleven. For other connections, compare the transfer
saving with the extra wait before rounding. A whole-number boundary is a tie. Equal round
trips give the same time difference for every count.

If the inputs are all known in advance, sending the requests together costs one round
trip in this model. They still share the connection's transfer rate. Both scenarios
ignore setup, request sizes, processing, loss and ramp-up. In practice the
[TCP window and round-trip time](https://datatracker.ietf.org/doc/html/rfc6349)
can limit throughput even on a fast link.

## Compare monthly observations

[Measurement Lab Monthly Stats](https://www.measurementlab.net/data/monthly-stats/)
provides download test summaries by country and territory under CC0. The year from
November 2025 through October 2026 contains 1,255,279,868 tests across 2,858 monthly
records for 246 codes. Each record gives the number of tests, median download speed and
the median of the minimum round-trip time (RTT) observed in each test. Reversing the
[latency percentile order](https://www.measurementlab.net/kb/monthly-stats-percentiles/)
leaves the median unchanged.

The two medians can come from different tests. Participation, devices, routes and server
selection vary. The counts measure [tests](https://www.measurementlab.net/tests/ndt/),
and one person can run many tests. The summaries describe the tests that ran. They cannot
predict how a particular connection will perform in the model.

For each code, read the twelve entries in `places` in chronological order. Each entry
contains the test count, bits per second and microseconds. Divide the last two values by
1,000,000 and 1,000 for Mbps and ms respectively. A null means a missing month. The
[extractor](../../src/dataviz/pipelines/bytes/source.py) checks that rounding to whole
bits per second and microseconds preserves the pair comparisons at source precision.

Keep places with at least 10,000 tests in **each** month. This gives a fixed panel of
79 places and 1,247,909,846 tests. Count each pair once, with equal weight. Across
79 × 78 ÷ 2 = 3,081 pairs, the [comparison](../../web/src/projects/bytes/observed/model.ts)
finds three patterns.

- **Trade-off** applies to 466 pairs. The same place had higher throughput and higher
  RTT in all twelve months. France had 12 such partners and Iraq had none.
- **One leads both** applies to 1,866 pairs. The same place had higher throughput and
  lower RTT every month, as the Netherlands did against Germany.
- **Mixed** covers the remaining 749 pairs, including ties and changes in direction.
  France trailed the Netherlands on throughput until September 2026, then led for two months.

In October, France recorded 102.45 Mbps and 14.261 ms across 2,487,662 tests. The United
Kingdom recorded 84.79 Mbps and 10.271 ms across 6,732,444 tests. The directions held
throughout the year. For the stricter comparison, require both gaps to reach 20% of
the lower value in every month. Check `5 × higher ≥ 6 × lower` on each measure before
formatting. The final column is a subset of the trade-offs.

| Minimum tests each month | Places | Pairs | Trade-offs | Both gaps ≥20% |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 152 | 11,476 | 1,771 | 988 |
| 10,000 | 79 | 3,081 | 466 | 252 |
| 50,000 | 59 | 1,711 | 259 | 126 |

## The race

Read one contiguous file from each source in independent trials. Each gets the same
link speed and a destination fast enough to accept the stream. Reading and sending
overlap. The slower component sets the pace.

```text
effective MB/s = min(device MB/s, link Mbps / 8)
finish in seconds = initial wait in seconds + file size in MB / effective MB/s
```

The 30 TB Seagate Exos M SATA disk (ST30000NM004K) starts ready. Use its maximum
outer-track rate of 275 MB/s and ignore the initial seek and rotation. Standby adds
30 seconds. The LTO-10 LA cartridge starts at the drive. Add 12 seconds to load and
65 seconds to position before streaming at 400 MB/s. PA needs 73 seconds for positioning.
Drop either delay if that step is already complete. These fixed examples combine nominal
load, average positioning and typical standby figures. They exclude robotics, queues,
caching, protocol costs, retries and compression.

For 100 GB on a 10 Gbps link, the disk takes 100,000 ÷ 275 = 363.64 seconds. Tape takes
77 + 100,000 ÷ 400 = 327 seconds. Solve for the file size at which both finish together
by dividing tape's extra wait by the disk's extra seconds per MB.

```text
77 / (1 / 275 − 1 / 400) = 67,760 MB
67,760 / 275 = 246.4 seconds
```

At 2.5 Gbps, tape slows to 312.5 MB/s. It takes 397 seconds and only catches up at
176.46 GB. At or below 2.2 Gbps both rates are equal and the disk keeps its 77-second
lead. With equal rates and equal waits every size ties. A positive crossing can also
fall outside the selectable 1 GB to 1 TB range.

For the original 100 GB, the link speed needed to tie is
`8 × 100,000 / (100,000 / 275 − 77)`, about 2,790.993 Mbps. The disk wins at 2,790 Mbps.
Tape wins at 2,791 Mbps by about 0.75 ms in the [model](../../web/src/projects/bytes/race/model.ts).
The specifications cannot resolve a real margin that small.

## Reading everything

Start at the first byte with one device, no network limit, no compression and no swaps.
At a fixed time, multiply seconds by MB/s, divide by 1,000 and stop at native capacity
in GB. Divide by that capacity to find the share read. The window represents a fraction
of stored data.
[Serpentine recording](https://www.ibm.com/docs/en/dtl?topic=media-lto-data-cartridge)
passes back and forth along the tape, so this fraction cannot locate the head.

| Tape | Capacity | Maximum rate | Read in an hour | Share read | Full read |
| --- | ---: | ---: | ---: | ---: | ---: |
| LTO-3 | 400 GB | 80 MB/s | 288 GB | 72% | 5,000 s |
| LTO-10 PA | 40 TB | 400 MB/s | 1.44 TB | 3.6% | 100,000 s |

For a fixed job, divide its size in MB by the rate. A 400 GB job takes 5,000 seconds
on LTO-3 and 1,000 seconds on PA. It exceeds the capacities of LTO-1 and LTO-2. A
100 GB job fits on every device. For full reads use each device's own capacity. PA
holds 100 times as much as LTO-3 and reads five times as fast, so it takes 20 times
as long to finish.

Compare within each family. LTO-1 through LTO-3 all take 5,000 seconds. The IBM 3592
series takes 7,500, 7,000, 6,250 and 6,400 seconds in order. The selected Seagate pair
takes about 2.72 times as long on the larger disk and the Samsung pair about 1.14 times
as long on the larger SSD. These comparisons use maximum native tape rates (full-height
for LTO-8), outer-track disk rates and sequential SAS SSD read rates. Speeds can fall
during a full read. These products cannot establish a market trend.

## Making room

The [catalogue](../../data/bytes/hardware.json) records the source pages for each model.
For LTO-5 through LTO-10 PA, read the merged cells in Fujifilm's table on page 2.
LTO-5 and LTO-6 share the 846 m entry. For the 1,280 LTO-5 data tracks use
[IBM announcement 112-163, page 6](https://www.ibm.com/docs/en/announcement_archive/ENUS112-163/ENUS112-163.PDF#page=6).

LTO-10 LA and PA both have 15,104 tracks. PA fits another 302 m into the same cartridge
by using thinner tape. Estimate the volume of the tape material in cm³ by multiplying
length in metres by width in millimetres and thickness in micrometres, then dividing by 1,000.

| Medium | Length | Width | Thickness | Estimated volume | Capacity |
| --- | ---: | ---: | ---: | ---: | ---: |
| LTO-10 LA | 1,035 m | 12.65 mm | 5.2 µm | 68.08 cm³ | 30 TB |
| LTO-10 PA | 1,337 m | 12.65 mm | 4.0 µm | 67.65 cm³ | 40 TB |

The two estimates are close given nominal dimensions. They omit reel packing. Holding
LA's average bytes per metre constant would give 30 × 1,337 ÷ 1,035 ≈ 38.75 TB.
The actual extra 10 TB takes 10,000,000 ÷ 400 = 25,000 seconds longer to read, or
6 h 56 min 40 s.

Now compare LTO-9 and LA. Both have 1,035 m of tape at 5.2 µm. Track count rises from
8,960 to 15,104 while capacity rises from 18 to 30 TB. The drawing shows how more
tracks can fit across the width. Track count alone cannot predict usable capacity,
and average bytes per metre cannot reveal microscopic bit spacing.

See the [reproduction runbook](../runbooks/bytes.md) to replay the edition.
