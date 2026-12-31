import { describe, expect, it } from "vitest";
import { clock, cohort, raceGaps, raceView, readRace, rescues } from "./race";
import type { RaceData } from "./data";

const initial = readRace(new URLSearchParams(), 3);
const chess: RaceData["cases"][number]["attempts"] = [
  [229.687, 0],
  [386.42, 1],
  [675.265, 1],
  [923.31, 0],
  [926.065, 0],
];
describe("five-way race", () => {
  it("keeps unrevealed grades and later finishes out of the preview", () => {
    const preview = raceView(chess, initial);
    expect(preview.rows.filter((r) => r.time !== "—")).toHaveLength(1);
    expect(new Set(preview.rows.map((r) => r.width)).size).toBe(1);
    expect(preview.rows.every((r) => !r.late)).toBe(true);
    expect(preview.rows.every((r) => !r.milestone)).toBe(true);
    expect(preview.interval).toBe("5 min extra");
    expect(preview.rows.map((r) => r.label).sort()).toEqual([
      "Returned",
      "Running",
      "Running",
      "Running",
      "Running",
    ]);
    expect(preview.rows).toEqual(raceView(chess, initial).rows);
    expect(clock(59.6)).toBe("1:00");
  });
  it("allows a later pass without using rounded times at the cutoff", () => {
    const first = raceView(chess, { ...initial, decision: "first" });
    const wait = raceView(chess, { ...initial, decision: "wait" });
    expect(
      raceView(
        chess.map(([t]) => [t, 0]),
        { ...initial, decision: "wait" },
      ).result,
    ).toContain("All five");
    expect(
      raceView(
        chess.map(([t]) => [t, 1]),
        { ...initial, decision: "first" },
      ).result,
    ).toContain("first solution passed");
    expect(first.returned).toBe(1);
    expect(first.result).toContain("The first solution failed at 3:50.");
    expect(wait.returned).toBe(2);
    expect(wait.result).toBe("B passed at 6:26, before your 8:50 deadline.");
    expect(wait.interval).toBe("E failed → B passed · +2:37");
    expect(wait.intervalWidth).toBeCloseTo(
      (100 * (386.42 - 229.687)) / wait.scale,
    );
    expect(
      wait.rows.filter((row) => row.milestone).map((row) => row.letter),
    ).toEqual(["B", "E"]);
    expect(wait.context).toBe(
      "2 of 5 finished by 8:50. 1 passed in time. Testing finds a passing solution. Pick at random and the chance of passing is 1 in 2.",
    );
    expect(
      wait.rows.filter((r) => r.label === "Passed" && !r.late),
    ).toHaveLength(1);
    expect(
      raceView(chess, { ...initial, delay: 2, decision: "wait" }).returned,
    ).toBe(1);
    const edge: typeof chess = [
      [0.1, 0],
      [60.1, 0],
      [60.2, 1],
      [61, 0],
      [62, 0],
    ];
    expect(
      raceView(edge, { ...initial, delay: 1, decision: "reveal" }).result,
    ).toContain("less than a second after the deadline");
    edge[1][1] = 1;
    expect(
      raceView(edge, { ...initial, delay: 1, decision: "wait" }).result,
    ).toContain("on your 1:00 deadline");
    expect(
      raceView(chess, { ...initial, delay: 2, decision: "wait" }).result,
    ).toContain("after your 5:50 deadline");
  });
  it.each([
    [0.2, "under a second"],
    [23, "23 s"],
    [59.6, "1:00"],
  ] as const)("labels a gap of %s seconds between answers", (gap, label) => {
    const attempts: typeof chess = [...chess];
    attempts[1] = [attempts[0][0] + gap, 1];
    const view = raceView(attempts, { ...initial, decision: "wait" });
    expect(view.interval).toBe("E failed → B passed · +" + label);
  });
  it("bounds and validates share parameters", () => {
    expect(
      readRace(new URLSearchParams("case=2&decision=wait&delay=1.6"), 3),
    ).toEqual({ index: 1, delay: 2, decision: "wait" });
    expect(
      readRace(new URLSearchParams("case=4&decision=maybe&delay=x"), 3),
    ).toEqual(initial);
    expect(
      readRace(new URLSearchParams("case=1&decision=first&delay=31"), 3).delay,
    ).toBe(30);
    expect(
      readRace(new URLSearchParams("decision=reveal&delay=-1"), 3).delay,
    ).toBe(1);
  });
  it("counts attempts for random selection and groups otherwise", () => {
    const data: RaceData = {
      groups: 8197,
      rows: 52104,
      tasks: 89,
      pairs: 95,
      passes: 18054,
      byDelay: [3826, 4266, 4459, 4566, 4625, 4683],
      ever: 4983,
      cases: [],
    };
    const race = {
      task: "example",
      agent: "codex",
      model: "gpt-5.2@openai",
      attempts: chess,
    } as const;
    const cases = [
      race,
      {
        ...race,
        attempts: [
          [0.1, 0],
          [120.1, 1],
          [121, 1],
          [130, 1],
          [500, 0],
        ] as typeof chess,
      },
      {
        ...race,
        attempts: [
          [1, 1],
          [90, 1],
          [100, 1],
          [110, 1],
          [500, 0],
        ] as typeof chess,
      },
    ];
    const sample = { ...data, cases };
    expect(rescues(sample, 2)[0].number).toBe("1 of 3");
    expect(rescues(sample, 5).map((r) => r.number)).toEqual([
      "2 of 3",
      "857 of 8,197",
    ]);
    const blind = [229560, 230246, 230614, 230452, 229848, 229222];
    expect(cohort(data, 5, blind).map((r) => [r.count, r.total])).toEqual([
      [18054, 40985],
      [3826, 8197],
      [null, 8197],
      [4683, 8197],
      [4983, 8197],
    ]);
    expect(raceGaps(cohort(data, 5, blind))).toEqual({
      checked: "+10.46",
      blind: "−0.07",
    });
    expect(raceGaps(cohort(data, 2, blind))).toEqual({
      checked: "+7.72",
      blind: "+0.21",
    });
    expect(cohort(data, 5, blind)[2].rate).toBeCloseTo(46.6068886991);
    expect(data.byDelay.map((_, i) => cohort(data, i, blind)[3].count)).toEqual(
      [...data.byDelay].sort((a, b) => a - b),
    );
  });
});

it("varies the finish order of every lane across the ten examples", () => {
  const results = Array.from(
    { length: 10 },
    (_, index) =>
      raceView(chess, { ...initial, index, decision: "reveal" }).rows,
  );
  for (let lane = 0; lane < 5; lane++) {
    expect(
      new Set(results.map((rows) => rows[lane].time)).size,
    ).toBeGreaterThan(2);
  }
});
