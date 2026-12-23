"""Small independent checks of grading, cohort boundaries and task resampling."""

from collections import defaultdict
from itertools import permutations
from statistics import mean

import pytest

from dataviz.pipelines.waiting import analysis as a


def test_recoveries_and_stop():
    grades = {"p": True, "q": False}
    run = a.Run("task", 5, 2, resolved=True, final="p", steps=[None, "p", "q", None])
    assert a.transitions(run, grades) == [5, 2, 3, 5]
    assert a.transitions(run._replace(steps=[*run.steps, "q"]), grades) == [5, 2, 3, 5]
    assert a.transitions(a.Run("task", 1, None, resolved=False, final=None, steps=[]), {}) == [1]


@pytest.mark.parametrize(
    ("fields", "message"),
    [
        ({"stop": 0}, "length"),
        ({"stop": 3}, "length"),
        ({"steps": ["bad"]}, "Missing"),
        ({"final": "bad"}, "Missing"),
        ({"resolved": False}, "submission"),
        ({"first": None}, "first pass"),
    ],
)
def test_bad_run(fields, message):
    run = a.Run("task", 1, 1, resolved=True, final="p", steps=[])._replace(**fields)
    with pytest.raises(ValueError, match=message):
        a.transitions(run, {"p": True})


@pytest.mark.parametrize(
    ("last", "reason"),
    [
        (None, "groupSize"),
        (("1", 5, 0), "trialNames"),
        (("  ", 5, 0), "trialNames"),
        (("x", float("inf"), 1), "durations"),
        (("x", float("nan"), 1), "durations"),
        (("x", None, 0), "durations"),
        (("x", 0, 1), "durations"),
        (("x", -1, 1), "durations"),
        (("x", 4, 1), "durations"),
        (("x", 5, None), "rewards"),
        (("x", 5, -1), "rewards"),
        (("x", 5, 0), None),
    ],
)
def test_exclude_whole_quintet(last, reason):
    rows = [(str(i), float(i), 1) for i in range(1, 5)]
    if last:
        rows.append(last)
    assert a.exclusion(rows) == reason


def test_grid_matches_direct_ordered_pairs():
    groups = {
        ("task", "a", "m"): [(60.0, 1), (120.0, 1), (180.0, 0), (240.0, 1), (2000.0, 1)],
        ("task", "b", "m"): [(61.0, 1), (62.0, 1), (63.0, 0), (64.0, 0), (65.0, 0)],
        ("other", "c", "n"): [(30.0, 0), (59.0, 1), (60.0, 0), (61.0, 1), (90.0, 1)],
    }
    grid, tasks, gaps = a.grid(groups)
    for elapsed, row in enumerate(grid):
        for horizon, cell in enumerate(row, 1):
            counts = [0] * 4
            differences = defaultdict(list)
            for (task, _, _), trials in groups.items():
                for (ta, ra), (tb, rb) in permutations(trials, 2):
                    if ta > 60 * elapsed:
                        wait = ra and ta <= 60 * (elapsed + horizon)
                        fresh = rb and tb <= 60 * horizon
                        differences[task].append(wait - fresh)
                        counts[3 - 2 * wait - fresh] += 1
            assert tasks[elapsed] == len(differences)
            assert gaps[elapsed][horizon - 1] == pytest.approx(
                mean(map(mean, differences.values())) * 100, abs=0.00005
            )
            assert cell[:4] == counts
            assert cell[4] <= cell[5]
            if elapsed == 0:
                assert cell[1] == cell[2]
                assert cell[4:] == [0, 0, 0]
    # At minute five only one task remains. Resampling the other twice is undefined.
    assert 2300 < grid[5][0][6] < 2700


def test_no_active_runs():
    with pytest.raises(ValueError, match="No active runs"):
        a.grid({("task", "a", "m"): [(float(i), 0) for i in range(1, 6)]})
