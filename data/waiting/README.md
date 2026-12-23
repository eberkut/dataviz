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

## First Back or First Green? and Still Running?

Yoonho Lee published the
[Terminal-Bench 2.0 trajectories](https://huggingface.co/datasets/yoonholee/terminalbench-trajectories/tree/04e8940f5b6736a7ce8d22224fe2f2af74163ed2)
under [Apache 2.0](../../LICENSE). The recordings come from the
[Terminal-Bench 2.0 leaderboard](https://www.tbench.ai/leaderboard/terminal-bench/2.0).

The `race` and `grid` fields are modified extracts. They contain selected benchmark labels, times,
binary outcomes, cohort totals and paired estimates. The reduction excludes conversation content,
code, trial identifiers and activity logs. Retain the license and identify modifications when
redistributing these extracts.

The [method](../../docs/methodology/waiting.md) explains the selection, numerical conventions and
reproduction command.
