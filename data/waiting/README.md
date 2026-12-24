# Are We There Yet? data

The [December 2026 edition](waiting.json) combines two independent analyses of recorded
coding-agent runs. Its [manifest](manifest.json) identifies the six source files by revision,
size and SHA-256. The edition dates the analysis. It does not date the underlying trials.

## Rewind

Musa Cim, Burak Topcu and Mahmut Taylan Kandemir published the
[Termination Lag trajectories](https://huggingface.co/datasets/musacim/termination-lag-trajectories/tree/cfd7808e4307a8b198c1ec85a8e4a7c705d91609)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See their
[paper](https://arxiv.org/abs/2611.14960) for the original study. The `rewind` field reduces
per-step patch grades and final results to stop positions and changes in pass status. Credit the
authors and identify these changes when reusing the derived data. Original repository code, tests
and issue text retain their own terms and are absent from this edition.

## First Isn’t Always Best and Still Running?

Yoonho Lee published the
[Terminal-Bench 2.0 trajectories](https://huggingface.co/datasets/yoonholee/terminalbench-trajectories/tree/04e8940f5b6736a7ce8d22224fe2f2af74163ed2)
under [Apache 2.0](../../LICENSE). The recordings come from the
[Terminal-Bench 2.0 leaderboard](https://www.tbench.ai/leaderboard/terminal-bench/2.0).

The `race` and `grid` fields are modified extracts. They contain selected benchmark labels, times,
binary outcomes, cohort totals and paired estimates. The [supplement](sensitivity.json) derives
blind selection rates, task counts and equal-task estimates from the same trials.
The reduction excludes conversation content, code, trial identifiers and activity logs.
Retain the license and identify modifications when redistributing these extracts.

Read the [method](../../docs/methodology/waiting.md) for the cohort and calculations or
[reproduce the edition](../../docs/runbooks/waiting.md) from the pinned files.

## Reading the arrays

- Each `rewind` row starts with the final step. The remaining numbers mark each change
  in grade, starting from failure. For example, `[71, 23, 31]` passes at steps 23 through
  30 and finishes failing at 71.
- Each `race.cases` entry lists five attempts in finish order as `[seconds, pass]`, with
  1 for a pass and 0 for a failure. The first entry in `race.byDelay` counts groups with
  a passing first answer. Each subsequent entry adds one minute to the deadline.
- In `grid`, row 0 is the start and column 0 means one minute left. Each cell gives the
  counts for both passing, only waiting passing, only restarting passing and neither passing,
  then the lower and upper 95% bounds in percentage points and the omitted resample count.
- In the supplement, divide `blindSixtieths` by 60 and then by `race.groups` for the
  probability of picking a pass at each delay. The `tasks` vector counts represented tasks
  per elapsed minute. The `equalTaskGaps` matrix follows the grid and gives the wait rate
  minus the restart rate in percentage points with each represented task weighted equally.
