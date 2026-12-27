import { describe, it, expect } from "vitest";
import { compare, defaults, encode, parse, time } from "./model";
import { ribbons, curves, printModel } from "./drawing";
import { experimentLink } from "../links";
import { compose } from "../export";
import { snapshot } from "../schema";
import raw from "../../../../../data/bytes/bytes.json";

describe("one wait per request", () => {
  it.each([
    [1, 810, 160],
    [10, 900, 880],
    [11, 910, 960],
    [100, 1800, 8080],
    [1000, 10800, 80080],
  ])("keeps all 10 MB at %i requests", (requests, a, b) => {
    const r = compare({ ...defaults, requests });
    expect(r.rows.map((x) => x.total)).toEqual([a, b]);
    expect(r.rows.map((x) => x.moving)).toEqual([800, 80]);
    expect(r.threshold).toBe(
      "B wins through 10 requests. A wins from 11 onward.",
    );
    for (const width of [310, 700]) {
      expect(ribbons(r, width).graphic).toContain(time(b));
      expect(curves(r, width).graphic).toContain(
        requests.toLocaleString("en-US") + "×",
      );
    }
    expect(printModel(r).notes).toContain(r.threshold);
  });
  it("solves whole-count ties, reversed links and parallel curves", () => {
    const tie = compare({ ...defaults, waitB: 82 });
    expect(tie.outcome).toBe("Both finish together.");
    expect(tie.threshold).toContain("Tie at 10.");
    expect(
      compare({ ...defaults, a: 1000, b: 100, waitA: 80, waitB: 10 }).threshold,
    ).toMatch(/^A wins/);
    expect(compare({ ...defaults, waitA: 80 }).threshold).toMatch(
      /^B wins from 1 /,
    );
    const same = compare({ ...defaults, a: 1000, waitA: 80 });
    expect(same.threshold).toContain("same time");
    expect(curves(same, 600).graphic).not.toContain("NaN");
    for (const [mb, waitB, n] of [
      [1, 82, 1],
      [1, 46, 2],
      [125, 19, 1000],
    ]) {
      const state = { ...defaults, mb, waitB, requests: n };
      expect(compare(state).threshold).toContain(
        "Tie at " + n.toLocaleString("en-US") + ".",
      );
    }
    const fine = compare({ ...defaults, mb: 1, a: 9999, b: 10000, waitA: 80 });
    expect(fine.outcome).toContain("under 0.001 ms");
    const short = compare({ ...defaults, waitA: 1, waitB: 1, b: 100 });
    expect(ribbons(short, 290).note).not.toContain("Dashed ticks");
    expect(ribbons(fine, 290).note).toContain("Dashed ticks");
  });
  it("accepts only whole, bounded settings and round trips the model", () => {
    expect(parse(new URLSearchParams())).toEqual(defaults);
    expect(parse(encode(defaults))).toEqual(defaults);
    for (const value of ["0", "-1", "1.5", "1001", "Infinity"])
      expect(() => parse(new URLSearchParams({ requests: value }))).toThrow();
  });
});
it("checks device scope and monthly observations before rendering", () => {
  expect(snapshot.parse(raw)).toEqual(raw);
  const missing = structuredClone(raw);
  delete missing.hardware[8].tracks;
  expect(snapshot.safeParse(missing).success).toBe(false);
  expect(snapshot.safeParse({ ...raw, places: {} }).success).toBe(false);
});
it("preserves the selection in the exported link and escapes it", () => {
  const path = experimentLink("same", encode(defaults));
  expect(path).toContain(experimentLink("same") + "?");
  const print = printModel(compare(defaults));
  const svg = compose(print, raw.edition, path);
  expect(svg).toContain("B finishes 20 ms earlier.");
  expect(svg).toContain("requests=10&amp;mb=10");
  expect(svg).not.toContain("undefined");
});
