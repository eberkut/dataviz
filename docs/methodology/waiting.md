# Are We There Yet? methods

The December 2026 edition asks how often a decision to stop, wait or restart would have coincided
with a passing result in recorded benchmark runs. A pass means that the benchmark accepted the
attempt. A passing patch can still have defects.

Rewind counts steps on SWE-bench Verified. The two other experiments measure elapsed seconds on
Terminal-Bench 2.0. There is no conversion between them.

## Reproduce the edition

The [source credits](../../data/waiting/README.md) identify both studies and the terms for reuse.
The [manifest](../../data/waiting/manifest.json) records the six pinned Parquet files. From the
repository root, run the following command for a full reproduction.

```bash
uv run python -m dataviz waiting
```

The first run downloads about 296 MB to `.local/waiting/`. The command checks each file's size and
SHA-256 before DuckDB reads selected columns. A complete cache needs no HTTP client. If a cache
entry fails verification, move the named file out of that directory and rerun the command.

The command writes to `.local/candidate/waiting/` only if it reproduces the
[published data](../../data/waiting/waiting.json) and the
[sensitivity checks](../../data/waiting/sensitivity.json) byte for byte. The supplement records
the edition's SHA-256. The [edition index](../../data/snapshots.json) pins both the original
manifest and the supplement. Source retrieval times in the new
manifest come from the local download timestamps and may differ. Normal builds use the checked-in
edition and need no connection to the dataset hosts.

Maintainers can run [Reproduce coding-agent results](../../.github/workflows/refresh-agents.yml)
on `main` for the same check in a clean environment. The workflow compares the manifests except
for retrieval times and reports the result digest. It does not publish an edition or retain the
downloaded files. A new edition requires a separate review of revisions, rights and calculations.

## Rewind

Each framework ran Qwen3-Coder-30B-A3B once per task on 500 tasks with a 100-step limit. One step
is a model response including its tool calls. The analysis retains unfinished runs, including
37 for mini-SWE-agent and 14 for OpenHands. The eight examples were chosen to illustrate changes
in outcome. Every cohort count uses all 500 tasks for the selected framework.

Within each framework, join grades on task ID and patch ID. At step `k` before the stop, read entry
`k − 1` in the patch list. A missing patch fails. An ID without a matching grade invalidates the
analysis. At and after the stop, use the submitted result. A list can end one step before the
stop. The [analysis](../../src/dataviz/pipelines/waiting/analysis.py) checks each submission against
its grade and the first pass against the reported first correct step.

Each row in `rewind.mini` or `rewind.openHands` starts with the stop, followed by the steps at which
the grade changed. Start in the failing state. For example, mini-SWE-agent's row for Django #11276
is `[71,23,31]`. It passed at step 23, lost that pass at 31 and finished at 71 without passing
again. The OpenHands row `[36,18]` passed at step 18 and stayed there.

| Framework and cap | Passing at cap | Later gains | Later losses | Passing at finish | Recorded steps avoided |
|---|---:|---:|---:|---:|---:|
| mini-SWE-agent at 25 | 90 | 76 | 4 | 162 | 55.4% of 27,569 |
| OpenHands at 40 | 177 | 44 | 2 | 219 | 28.6% of 27,562 |

At step 25, four of the 90 passing mini-SWE-agent runs eventually failed, while 76 other runs
finished passing. That gives 90 − 4 + 76 = 162 final passes. For each run, subtract the cap from
the stop and count only positive differences. Divide the sum by total recorded steps to get the
fraction avoided. A step has no fixed cost or duration. These grades were hidden from the agents
and would generally be unknown at the time of a stopping decision.

## Terminal-Bench cohort

Group all 52,104 rows by task, agent and model. Each key must be nonblank. Keep a group only if it
has five trials with distinct nonblank trial names, five distinct finite positive durations and
binary rewards. Exclude the whole group if any condition fails.

Of 9,701 groups, 1,504 had a different number of rows. All remaining groups met the other criteria.
That leaves 8,197 groups with 40,985 attempts across 89 tasks and 95 agent/model combinations.
Tasks with more qualifying combinations contribute more groups. The excluded rows passed
less often (2,595/11,119, or 23.34%) than the retained rows (18,054/40,985, or 44.05%).

| Rows per group | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 9 | 10 | 12 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Groups | 271 | 46 | 13 | 194 | 8,197 | 2 | 4 | 29 | 852 | 93 |

As a sensitivity check, select distinct rows on task, agent, model, trial name, duration and
reward before grouping. This removes 4,952 repeats and leaves 9,079 groups of five. One group
has tied durations. Across the remaining 9,078 groups, the number with a passing answer rises
from 4,024 at first return to 4,987 five minutes later. The gain is 10.61 percentage points,
compared with 10.46 in the edition. At ten minutes elapsed with ten left, the advantage of
waiting over restarting changes from 9.67 to 9.13 points. A match on six fields cannot establish
that two records describe the same execution. The edition retains the original grouping rule.

### First Isn’t Always Best

Start all five recorded durations together. For each extra minute from zero through 30, count the
groups in which a passing attempt finished by the first finish time plus that delay. A finish
exactly on the deadline counts. The calculation uses the source durations before rounding.

| Selection | Passed | Denominator |
|---|---:|---:|
| Random single attempt | 18,054 | 40,985 attempts |
| First return | 3,826 | 8,197 groups |
| Any pass within two more minutes | 4,459 | 8,197 groups |
| Any pass within five more minutes | 4,683 | 8,197 groups |
| Any pass by the end | 4,983 | 8,197 groups |

The single-attempt rate is the exact average across trials. The other rows count each group at
most once. Choose a deadline before seeing any grades. At that deadline a perfect checker instantly
identifies any passing answers already back. These rates are upper bounds for selecting a pass.
All five attempts use computing time and run simultaneously without resource contention.

In the chess example, the first answer arrives at 3:50 and fails. The next arrives at 6:26 and
passes. Two extra minutes would miss it. With five extra minutes, the check takes place at 8:50.

For a blind pick, give each answer available by the deadline the same chance of selection.
Average the passing fraction across groups, giving every group equal weight. The
[supplement](../../data/waiting/sensitivity.json) stores the sum of those fractions in sixtieths
in `blindSixtieths`. For each delay from 0 to 30 minutes, divide that entry by 60 and then by
`race.groups`. For the perfect checker, divide `race.byDelay` at the same index by `race.groups`.
Index zero gives the first-return rate for both.
At five minutes the blind rate is 229,222 / (60 × 8,197), or 46.61%. The first return passes
46.68% of the time. With a checker, the best available answer passes 57.13% of the time.

The ten examples deliberately feature reversals. In five of them a later pass rescued a failed
first answer within five minutes. This happened in seven of the 89 Codex with GPT-5.2 groups
and 857 of all 8,197 groups.

### Still Running?

For each group, pair every ongoing attempt A with each of the four other attempts B as a possible
restart. Use the same task, agent and model. A remains eligible only when its duration exceeds
the elapsed time. Waiting succeeds if A passes by elapsed time plus time left. Restarting succeeds
if B passes within the time left. Restarting consumes no setup time and transfers no progress.

Rows of `grid` span 0–30 elapsed minutes. Columns span 1–45 minutes left. Each cell stores counts
in the order both pass, only waiting passes, only restarting passes, neither passes. The next two
values are interval endpoints in percentage points, followed by the number of omitted replicates.

At ten minutes elapsed and ten left, 16,390 runs remain active, giving 65,560 ordered pairs.
The counts are `[3247,9237,2899,50177]`. Waiting passes in (3,247 + 9,237) / 65,560 = 19.04%
of pairs and restarting in (3,247 + 2,899) / 65,560 = 9.37%. The difference is +9.7 percentage
points, with a 95% interval from +7.4 to +12.2. With 30 minutes left instead, the difference
is −0.32 points and the interval spans zero (−2.0 to +1.4). At zero elapsed minutes, reversing
each ordered pair gives an exact tie at every horizon.

Pairs overlap. To estimate uncertainty, resample the 89 tasks with replacement 10,000 times,
using NumPy's `default_rng(411)` and equal multinomial probabilities in sorted task order.
Reuse the same draws across cells. For each draw, divide the weighted sum of wait-only minus
restart-only counts by the weighted eligible pair count. Multiply by 100 and take the 2.5th and
97.5th percentiles across draws. Omit draws with no eligible pairs. None were omitted here.

The intervals describe variation under task resampling for one cell at a time. They do not measure
the causal effect of interrupting a real session or establish a best policy across the grid.
When an endpoint is close to zero, another set of bootstrap draws can shift the boundary
between a lead and an inconclusive result by a cell.

### Which tasks count most?

Each ongoing attempt has four possible restarts, so each ongoing attempt carries the same weight.
Tasks with more ongoing attempts contribute more. Resampling tasks for the interval leaves that
choice of weights intact.

For a second view, calculate the gap separately for each task with at least one ongoing run.
Divide the difference between wait-only and restart-only counts by the number of eligible pairs
for that task. Average those fractions across represented tasks and multiply by 100. The
supplement stores this result in `equalTaskGaps` and the number of represented tasks at each
elapsed minute in `tasks`. The interval on the map applies only to the original estimate.

| Elapsed | Left | Ongoing runs | Tasks | Gap per ongoing run | Gap with equal task weights |
|---|---|---:|---:|---:|---:|
| 10 min | 10 min | 16,390 | 89 | +9.67 points | +8.77 points |
| 30 min | 10 min | 4,040 | 79 | +6.50 points | −5.89 points |
| 30 min | 17 min | 4,040 | 79 | +4.88 points | −9.82 points |

At 30 minutes the ten tasks with the most ongoing attempts account for 48.34% of those runs.
With ten minutes left, those tasks contribute 5.08 points of the 6.50-point gap. Giving each
represented task equal weight reverses the sign. Both calculations use the same pairs.
The estimates have opposite signs in 486 of the 1,350 settings with positive elapsed time.
That fraction describes how much of the map changes. Settings reuse the same runs, so we
cannot interpret it as the probability that a restart would help.

## What if a restart takes a minute?

Hold the elapsed time and eligible pairs fixed. Take the waiting rate at the original deadline
and the restart rate from the preceding column. With only one minute left, a fresh attempt has
no time to finish. At ten minutes elapsed and ten left the gap grows from +9.67 to +11.23 points.
Across the 1,350 cells with positive elapsed time, the estimated gap changes sign in 34. These
are point estimates. The original intervals apply to an immediate restart.

## Reviewing the next edition

Compare source revisions and licenses, then report how many rows, groups and tasks each
selection rule retains. Identify tasks shared across editions and any changes to the illustrated
examples. Compare rates on matched settings and explain changes to weighting or interval
construction before interpreting differences. Record file sizes and digests for the edition
and its supplement. Check what happens when someone opens a link to the earlier edition.
