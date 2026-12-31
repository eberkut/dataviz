import { describe, expect, it } from "vitest";
import { curves, illustration, params, playback, position } from "./rewind";
import { rewind } from "../../../../data/waiting/waiting.json";

it("keeps the two changes at step 42 distinct from the example timelines", () => {
  const { values } = curves(rewind).mini;
  expect(values.slice(41, 43)).toEqual([130, 130]);
  const changes = rewind.mini.map(([, ...flips]) => flips);
  expect(changes.slice(0, 8).some((flips) => flips.includes(42))).toBe(false);
  expect(changes.filter((flips) => flips.includes(42))).toEqual([
    [42],
    [24, 42, 43, 47, 59],
  ]);
});

// Include an immediate pass, a one-step recovery, a late loss and an unfinished run.
const mini = [[1, 1], [71, 23, 31], [64, 14, 21, 23, 27, 31, 35, 54], [100]];
const data = {
  mini,
  openHands: [
    [39, 19],
    [36, 18],
  ],
};
const initial = position(new URLSearchParams());

describe("Rewind", () => {
  it("normalizes and restores the choice", () => {
    expect(initial).toEqual({
      framework: "mini",
      step: 25,
      lane: 2,
      reveal: false,
    });
    expect(
      position(
        new URLSearchParams("step=-3&lane=11&framework=bogus&reveal=yes"),
      ),
    ).toEqual({ ...initial, step: 1 });
    expect(position(new URLSearchParams("step=3.1&lane=2.2"))).toEqual(initial);
    expect(position(new URLSearchParams(params(initial)))).toEqual(initial);
    const alternate = position(
      new URLSearchParams("step=212&lane=8&framework=openHands&reveal=1"),
    );
    expect(alternate).toEqual({
      framework: "openHands",
      step: 100,
      lane: 8,
      reveal: true,
    });
    expect(position(new URLSearchParams(params(alternate)))).toEqual(alternate);
  });

  it("withholds future grades, stops and cohort outcomes", () => {
    const result = playback(data, initial);
    expect(result.answer).toBe("3 of 4 would pass with a limit of 25 steps");
    expect(result.selected.history).toBe("1–22 fail, 23–25 pass");
    expect(result.result).toBe("");
    expect(result.savings).toBe("");
    expect(result.lanes[0]).toMatchObject({
      status: "Pass",
      finished: true,
      last: 1,
      history: "1 pass",
    });
    expect(result.lanes[1]).toMatchObject({
      status: "Pass",
      finished: false,
      last: 25,
    });
    const alternate = {
      ...data,
      mini: [[1, 1], [80, 23], [94, 14, 21, 23], [99]],
    };
    expect(playback(alternate, initial)).toEqual(result);
    expect(illustration(alternate, initial, "2026-12")).toBe(
      illustration(data, initial, "2026-12"),
    );
  });

  it("counts flips at their exact steps and preserves later recoveries", () => {
    for (const [step, status] of [
      [22, "Fail"],
      [23, "Pass"],
      [30, "Pass"],
      [31, "Fail"],
      [71, "Fail"],
    ] as const) {
      expect(playback(data, { ...initial, step }).selected.status).toBe(status);
    }
    const result = playback(data, { ...initial, reveal: true });
    expect(result.selected).toMatchObject({
      last: 71,
      finished: true,
      grade: "lost",
      status: "Pass",
    });
    expect(result.result).toBe(
      "By the finish, 1 lost a pass and 0 gained one. 2 passed at both points.",
    );
    expect(result.savings).toBe(
      "67.8% of 236 recorded steps avoided. Step length and cost vary.",
    );
    expect(result.lanes[2]!.history).toContain("35–53 fail, 54–64 pass");
    expect(
      illustration(data, { ...initial, reveal: true }, "2026-12"),
    ).toContain(result.result);
    expect(
      playback(data, { ...initial, step: 1, reveal: true }).result,
    ).toContain("1 gained one");
  });

  it("aligns the full cohort trace with the playhead through a last-step loss", () => {
    const sample = { ...data, mini: [...mini, [100, 99, 100]] };
    const series = curves(sample).mini.values;
    expect(series[0]).toBe(0);
    for (let step = 1; step <= 100; step++) {
      expect(series[step]).toBe(playback(sample, { ...initial, step }).passing);
    }
    expect(series[99]! - series[100]!).toBe(1);
  });

  it("retains opposing changes when the total stays flat", () => {
    const { mini } = curves(data);
    expect(mini.values[31]).toBe(mini.values[30]);
    expect(mini.gains[31]).toBe(1);
    expect(mini.losses[31]).toBe(1);
    expect(mini.gains[1]).toBe(1);
    expect(mini.losses[1]).toBe(0);
    expect(mini.rising.match(/M/g)).toHaveLength(6);
    expect(mini.falling.match(/M/g)).toHaveLength(4);
  });

  it("keeps a common scale and only exports the curve after reveal", () => {
    const sample = { ...data, openHands: Array<number[]>(51).fill([25, 1]) };
    const { mini, openHands, ceiling } = curves(sample);
    expect(ceiling).toBe(100);
    expect(mini.finish).toBe(2);
    expect(openHands.finish).toBe(51);
    const preview = illustration(sample, initial, "2026-12");
    expect(preview).not.toContain(mini.path);
    expect(preview).not.toContain(mini.rising);
    expect(preview).toContain("4 handpicked examples");
    const image = illustration(sample, { ...initial, reveal: true }, "2026-12");
    expect(image).toContain(mini.path);
    expect(image).toContain(mini.rising);
    expect(image).toContain(mini.falling);
    expect(image).toContain("Step 24 → 25");
    expect(image).toContain("Limit · 3");
    expect(image).toContain("Finish · 2");
  });

  it("carries finished grades to the cap and avoids no steps there", () => {
    const final = playback(data, {
      ...initial,
      step: 100,
      reveal: true,
      framework: "openHands",
    });
    expect(final.answer).toBe(
      "2 of 2 pass with a 100-step limit. 2 pass at the finish.",
    );
    expect(final.savings).toBe(
      "0.0% of 75 recorded steps avoided. Step length and cost vary.",
    );
    expect(final.selected.history).toBe("1–17 fail, 18–36 pass");
  });
});
