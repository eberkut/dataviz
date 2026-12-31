import { describe, expect, it } from "vitest";
import raw from "../../../../../data/bytes/bytes.json";
import { snapshot } from "../schema";
import { print, scatter, strips } from "./charts";
import {
  classify,
  compare,
  coverage,
  eligible,
  floors,
  name,
  opening,
  parameters,
  parse,
  partners,
  rtt,
  shortfall,
  speed,
  type Year,
} from "./model";

const { places } = snapshot.parse(raw);
const panels = floors.map((f) => coverage(places, f));
const panel = panels[1];
const constant = (rate: number, time: number): Year =>
  Array.from({ length: 12 }, () => [10000, rate, time]);

describe("fixed monthly panels", () => {
  it("counts unordered pairs, strict directions and both 20% gaps", () => {
    expect(
      panels.map((p) => [p.codes.length, p.pairs, ...p.totals, p.strong]),
    ).toEqual([
      [152, 11476, 1771, 6220, 3485, 988],
      [79, 3081, 466, 1866, 749, 252],
      [59, 1711, 259, 984, 468, 126],
    ]);
    expect(
      Object.values(panel.rows)
        .flat()
        .reduce((n, r) => n + r[0], 0),
    ).toBe(1247909846);
    expect(partners(panel, "FR").map((list) => list.length)).toEqual([
      12, 52, 14,
    ]);
    expect(partners(panel, "IQ").map((list) => list.length)).toEqual([
      0, 68, 10,
    ]);
    expect(partners(panels[2], "IQ")).toEqual([[], [], []]);
  });
  it("matches an independent annual comparison in both orders", () => {
    let errors = 0;
    for (const [i, a] of Object.values(panels[0].rows).entries()) {
      for (const b of Object.values(panels[0].rows).slice(i + 1)) {
        const higher = (u: Year, v: Year, k: number) =>
          u.every((r, j) => r[k] > v[j][k]);
        const faster = higher(a, b, 1) ? a : higher(b, a, 1) ? b : null;
        const longer = higher(a, b, 2) ? a : higher(b, a, 2) ? b : null;
        const group = !faster || !longer ? 2 : faster === longer ? 0 : 1;
        if (classify(a, b) !== group || classify(b, a) !== group) errors++;
      }
    }
    expect(errors).toBe(0);
  });
  it("admits equality at the coverage and 20% boundaries, never a missing month", () => {
    const a = constant(100, 100),
      b = constant(120, 120);
    expect(coverage({ FR: a, GB: b }, 10000).strong).toBe(1);
    b[11][1]--;
    expect(coverage({ FR: a, GB: b }, 10000).strong).toBe(0);
    expect(eligible([...a.slice(1), null], 1000)).toBe(false);
    expect(eligible(a, 10001)).toBe(false);
    expect(classify(a, a)).toBe(2);
    b[11][1] = 100;
    expect(classify(a, b)).toBe(2);
  });
  it("compares before rounding and reports a tie without choosing a winner", () => {
    const same = constant(10000001, 12001),
      other = constant(10000000, 12001);
    const p = coverage({ FR: same, GB: other }, 10000);
    const result = compare(p, opening)!;
    expect(result.digits).toBe(6);
    expect(speed(same[0], result.digits)).toBe("10.000001");
    expect(result.answer).toContain("Median round-trip times tied");
    expect(strips(result, opening, 310)).toContain("Oct · Tie");
    same[11][1]--;
    expect(compare(p, opening)?.answer).toContain(
      "Median download speeds tied",
    );
  });
});
describe("observation state and graphics", () => {
  it("round trips codes and dates and rejects impossible comparisons", () => {
    expect(parse(new URLSearchParams(), places)).toEqual(opening);
    const s = { pin: "NL", peer: "DE", month: 0, floor: 1000 };
    expect(parse(parameters(s), places)).toEqual(s);
    expect(name("GB")).toBe("United Kingdom");
    expect(name("XK")).toBeTruthy();
    expect(name("XX")).toBe("XX");
    for (const query of [
      "floor=0",
      "month=2026-11",
      "pin=GB",
      "peer=toString",
      "pin=ZZ",
      "pin=AD&peer=AD",
    ]) {
      expect(() => parse(new URLSearchParams(query), places)).toThrow();
    }
  });
  it("opens on the France and UK trade-off and finds the September change", () => {
    const pair = compare(panel, opening)!;
    expect([
      speed(pair.a[11]),
      speed(pair.b[11]),
      rtt(pair.a[11]),
      rtt(pair.b[11]),
    ]).toEqual(["102.45", "84.79", "14.261", "10.271"]);
    expect(pair.group).toBe(0);
    expect(compare(panel, { ...opening, peer: "NL" })?.changes).toEqual([10]);
    expect(compare(panel, { ...opening, pin: "NL", peer: "DE" })?.group).toBe(
      1,
    );
    expect(compare(panel, { ...opening, pin: "DE", peer: "NL" })?.answer).toBe(
      "Tests in the Netherlands had a higher median download speed and a shorter median round trip.",
    );
    expect(
      print(places, panels[0], { ...opening, floor: 1000 }).graphic,
    ).toContain("Both scales are logarithmic.");
    expect(scatter(panel, { ...opening, pin: "MG" }, 320)).toContain(
      ">MG</text>",
    );
    expect(
      compare(panel, { ...opening, pin: "GB", peer: "FR" })?.answer,
    ).toContain(
      "Median download speed was higher in France. Median round-trip time was shorter in the United Kingdom.",
    );
    const output = print(places, panel, opening);
    expect(output.graphic).toContain("2,487,662 tests");
    expect(output.notes.join(" ")).toContain("466 of 3,081");
    expect(output.notes.join(" ")).toContain(pair.answer);
  });
  it("separates labels even when both places occupy the same point near the axis", () => {
    const row = constant(10000000, 12000);
    const chart = scatter(coverage({ FR: row, GB: row }, 10000), opening, 284);
    const labels = Array.from(
      chart.matchAll(/<text [^>]*y="([0-9.]+)"[^>]*>(?:FR|GB)<\/text>/g),
      (match) => Number(match[1]),
    );
    expect(labels[1] - labels[0]).toBeGreaterThan(18);
  });
  it("keeps all eligible observations, axis labels and selected leaders in the drawing", () => {
    for (const p of panels) {
      for (const width of [310, 540]) {
        const chart = scatter(p, opening, width);
        expect(chart.match(/data-dot=/g)).toHaveLength(p.codes.length);
        expect(chart.match(/<polyline/g)).toHaveLength(2);
        expect(chart).toContain("Faster downloads");
        expect(chart).toContain("Shorter round trip");
        const plot = strips(compare(p, opening)!, opening, width);
        expect(plot).toContain("Oct · FR");
        expect(plot).toContain("Oct · GB");
        expect(plot.match(/data-month=/g)).toHaveLength(12);
        expect(plot + chart).not.toMatch(/NaN|Infinity|undefined/);
      }
    }
  });
  it("retains excluded places and names the shortfall in the still", () => {
    const s = { ...opening, pin: "IQ", floor: 50000 };
    expect(parse(parameters(s), places)).toEqual(s);
    expect(compare(panels[2], s)).toBeNull();
    expect(shortfall(places, s)).toContain("17,408 short");
    const output = print(places, panels[2], s);
    expect(output.notes[0]).toContain("Iraq");
    expect(output.graphic.match(/<polyline/g)).toHaveLength(1);
    expect(compare(panels[2], { ...s, pin: "FR", peer: "IQ" })).toBeNull();
  });
});
