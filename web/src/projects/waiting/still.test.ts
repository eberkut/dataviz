import { expect, it } from "vitest";
import {
  compare,
  disagreementText,
  readStill,
  shade,
  signed,
  taskEstimate,
} from "./still";
it("defaults to ten plus ten and normalizes time controls", () => {
  expect(readStill(new URLSearchParams("decision=maybe&left=x"))).toEqual({
    elapsed: 10,
    left: 10,
    decision: null,
  });
  expect(
    readStill(new URLSearchParams("decision=restart&elapsed=-2&left=100")),
  ).toEqual({ elapsed: 0, left: 45, decision: "restart" });
  expect(
    readStill(new URLSearchParams("decision=wait&elapsed=32&left=0")),
  ).toEqual({ elapsed: 30, left: 1, decision: "wait" });
});
it("compares successes across the same ordered pairs", () => {
  const choice = compare([3247, 9237, 2899, 50177, 7.4, 12.2, 0]);
  expect(choice.pairs).toBe(16390 * 4);
  expect(choice.wait.toFixed(2)).toBe("19.04");
  expect(choice.restart.toFixed(2)).toBe("9.37");
  expect(choice.direction).toBe("wait");
  expect(signed(choice.gap)).toBe("+9.67");
  const ties = compare([11064, 6104, 6314, 42078, -2, 1.4, 0]);
  expect(signed(ties.gap)).toBe("−0.32");
  expect(ties.direction).toBe("unclear");
  expect(compare([1, 1, 1, 1, 0, 0, 0]).gap).toBe(0);
  expect(compare([0, 1, 3, 0, -80, -4, 0]).direction).toBe("restart");
  expect(shade(0, "unclear")).toBe(shade(ties.gap, ties.direction));
  expect(shade(8, "wait")).not.toBe(shade(-8, "restart"));
  expect(shade(16, "wait")).toBe(shade(12, "wait"));
});

it("calls out opposite point estimates independently of interval classification", () => {
  expect(taskEstimate(6.5, -5.89)).toEqual({
    reversed: true,
    text: "Equal task weights: −5.89 points. No interval calculated. Opposite signs.",
  });
  expect(taskEstimate(-0.002, 0.003).text).toContain(
    "Equal task weights: +0.0030 points.",
  );
  for (const [gap, equal] of [
    [1, 2],
    [-1, -2],
    [0, 1],
    [1, 0],
    [0, 0],
  ]) {
    expect(taskEstimate(gap, equal).reversed).toBe(false);
  }
});

it("keeps small nonzero values distinguishable from a tie", () => {
  expect(signed(-0.0047)).toBe("−0.0047");
  expect(signed(0.0034258)).toBe("+0.0034");
  expect(signed(0)).toBe("0.00");
});

it("describes both directions of disagreement without assuming this edition’s result", () => {
  expect(disagreementText(0, 0)).toBe("");
  expect(disagreementText(0, 1)).toContain(
    "restarting by run and waiting by task",
  );
  expect(disagreementText(2, 0)).toContain(
    "In all 2, the gap favours waiting by run",
  );
  expect(disagreementText(2, 3)).toContain(
    "2 favour waiting and 3 favour restarting",
  );
});
