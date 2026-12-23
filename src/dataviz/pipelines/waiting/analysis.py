"""Reconstruct pass states and compare recorded attempts within the same task and setting."""

from collections import Counter, defaultdict
from itertools import groupby, pairwise
from math import isfinite
from operator import itemgetter
from typing import TYPE_CHECKING, NamedTuple

import numpy as np

from dataviz.pipelines.waiting import REPLICATES

if TYPE_CHECKING:
    from pathlib import Path

    import duckdb

EXAMPLES = (
    "astropy__astropy-7166",
    "django__django-11276",
    "django__django-12155",
    "django__django-13786",
    "matplotlib__matplotlib-24637",
    "pylint-dev__pylint-7277",
    "sympy__sympy-22456",
    "astropy__astropy-8707",
)
RACES = (
    "chess-best-move",
    "bn-fit-modify",
    "caffe-cifar-10",
    "cancel-async-tasks",
    "db-wal-recovery",
    "adaptive-rejection-sampler",
    "build-cython-ext",
    "large-scale-text-editing",
    "pypi-server",
    "query-optimize",
)
STEP_LIMIT = 100
ATTEMPTS = 5
type Key = tuple[str, str, str]
type Trial = tuple[str, float, int]
type Groups = dict[Key, list[tuple[float, int]]]


class Run(NamedTuple):
    task: str
    stop: int
    first: int | None
    resolved: bool
    final: str | None
    steps: list[str | None]


def transitions(run: Run, grades: dict[str, bool]) -> list[int]:
    """Resolve the submission separately, including when there is no final step snapshot."""
    if not 1 <= run.stop <= STEP_LIMIT or len(run.steps) not in {run.stop, run.stop - 1}:
        raise ValueError("Invalid run length")
    try:
        states = [False if patch is None else grades[patch] for patch in run.steps]
        submitted = False if run.final is None else grades[run.final]
    except KeyError:
        raise ValueError("Missing patch grade") from None
    if submitted != run.resolved:
        raise ValueError("Inconsistent submission")
    states[run.stop - 1 :] = [submitted]
    flips = [k for k, (a, b) in enumerate(pairwise([False, *states]), 1) if a != b]
    if (flips[0] if flips else None) != run.first:
        raise ValueError("Inconsistent first pass")
    return [run.stop, *flips]


def rewind(db: duckdb.DuckDBPyConnection, trajectories: Path, patches: Path) -> list[list[int]]:
    grades: dict[str, dict[str, bool]] = defaultdict(dict)
    for task, patch, passed in db.execute(
        "SELECT instance_id, patch_id, resolved FROM read_parquet(?)", [str(patches)]
    ).fetchall():
        if patch in grades[task] or not isinstance(passed, bool):
            raise ValueError("Invalid patch grade")
        grades[task][patch] = passed
    lanes = {}
    for row in db.execute(
        """SELECT instance_id, stop, first_correct, resolved, final_patch_id, step_patch_ids
        FROM read_parquet(?) ORDER BY instance_id""",
        [str(trajectories)],
    ).fetchall():
        run = Run(*row)
        if run.task in lanes:
            raise ValueError("Duplicate run")
        lanes[run.task] = transitions(run, grades[run.task])
    return [*(lanes.pop(key) for key in EXAMPLES), *lanes.values()]


def exclusion(rows: list[Trial]) -> str | None:
    if len(rows) != ATTEMPTS:
        return "groupSize"
    if len({name for name, _, _ in rows if name and name.strip()}) != ATTEMPTS:
        return "trialNames"
    if len({d for _, d, _ in rows if d and isfinite(d) and d > 0}) != ATTEMPTS:
        return "durations"
    if any(reward not in (0, 1) for _, _, reward in rows):
        return "rewards"
    return None


def select(db: duckdb.DuckDBPyConnection, files: list[Path]) -> tuple[int, Groups, Counter[str]]:
    rows = db.execute(
        """SELECT task_name, agent, model, trial_name, duration_seconds, reward
           FROM read_parquet(?) ORDER BY task_name, agent, model, duration_seconds""",
        [[str(path) for path in files]],
    ).fetchall()
    groups: Groups = {}
    excluded: Counter[str] = Counter()
    for key, items in groupby(rows, itemgetter(0, 1, 2)):
        if not all(part and part.strip() for part in key):
            raise ValueError("Missing task, agent or model")
        trials = [r[3:] for r in items]
        if reason := exclusion(trials):
            excluded[reason] += 1
        else:
            groups[key] = [(d, r) for _, d, r in trials]
    return len(rows), groups, excluded


def _number(value: float) -> float:
    return int(value) if value.is_integer() else value


def race(rows: int, groups: Groups) -> dict:
    delays = [
        d - attempts[0][0]
        for attempts in groups.values()
        if (d := next((time for time, passed in attempts if passed), None)) is not None
    ]
    agent, model = "codex", "gpt-5.2@openai"
    return {
        "rows": rows,
        "groups": len(groups),
        "tasks": len({k[0] for k in groups}),
        "pairs": len({k[1:] for k in groups}),
        "passes": sum(p for attempts in groups.values() for _, p in attempts),
        "byDelay": [sum(d <= 60 * m for d in delays) for m in range(31)],
        "ever": len(delays),
        "cases": [
            {
                "task": task,
                "agent": agent,
                "model": model,
                "attempts": [[_number(d), p] for d, p in groups[task, agent, model]],
            }
            for task in RACES
        ],
    }


def blind_picks(groups: Groups) -> list[int]:
    """Sum per-group pass probabilities exactly. Sixty divides evenly by 1 through 5."""
    scores = []
    for minute in range(31):
        score = 0
        for attempts in groups.values():
            cutoff = attempts[0][0] + minute * 60
            timely = [passed for time, passed in attempts if time <= cutoff]
            score += 60 * sum(timely) // len(timely)
        scores.append(score)
    return scores


class Comparison(NamedTuple):
    cells: list
    tasks: list[int]
    equal_task_gaps: list[list[float]]


def grid(groups: Groups) -> Comparison:
    """Count eligible ordered pairs by task. Bootstrap tasks once for the entire grid."""
    tasks, index = np.unique([k[0] for k in groups], return_inverse=True)
    data = np.array(list(groups.values()))
    durations = data[:, :, 0]
    passed_at = np.where(data[:, :, 1], durations, np.inf)
    weights = (
        np.random.default_rng(411)
        .multinomial(len(tasks), np.full(len(tasks), 1 / len(tasks)), size=REPLICATES)
        .astype(float)
    )
    grid_rows = []
    support = []
    task_gaps = []
    for elapsed in range(31):
        active = durations > 60 * elapsed
        denominators = 4 * np.bincount(index, active.sum(axis=1))
        totals = np.einsum("rt,t->r", weights, denominators)
        valid = totals > 0
        if not valid.any():
            raise ValueError("No active runs at this cutoff")
        counts = []
        differences = []
        for horizon in range(1, 46):
            waiting = active & (passed_at <= 60 * (elapsed + horizon))
            # Each eligible run can restart on any passing attempt except itself.
            fresh = passed_at <= 60 * horizon
            options = fresh.sum(axis=1, keepdims=True) - fresh
            both = int((options * waiting).sum())
            wait = 4 * waiting.sum(axis=1)
            restart = (active * options).sum(axis=1)
            counts.append(
                [
                    both,
                    int(wait.sum()) - both,
                    int(restart.sum()) - both,
                    int(denominators.sum() - wait.sum() - restart.sum()) + both,
                ]
            )
            differences.append(np.bincount(index, wait - restart))
        by_task = np.stack(differences)
        represented = denominators > 0
        support.append(int(represented.sum()))
        gaps = by_task[:, represented] / denominators[represented]
        task_gaps.append((100 * gaps.mean(axis=1)).round(4).tolist())
        weighted = np.einsum("rt,ht->rh", weights, by_task)
        estimates = weighted[valid] * 100 / totals[valid, None]
        intervals = np.percentile(estimates, [2.5, 97.5], axis=0).T.round(4)
        grid_rows.append(
            [
                [*cell, *map(_number, bounds), int((~valid).sum())]
                for cell, bounds in zip(counts, intervals.tolist(), strict=True)
            ]
        )
    return Comparison(grid_rows, support, task_gaps)
