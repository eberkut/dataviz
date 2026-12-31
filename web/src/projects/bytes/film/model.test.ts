import { expect, it } from "vitest";
import { devices } from "../../../../../data/bytes/hardware.json";
import { compare, normalize, tapes, volume } from "./model";
import type { Data } from "../types";
import { print } from "./drawing";

const data: Data = {
  hardware: devices as Data["hardware"],
  edition: "2026-10",
  places: {},
};
const all = tapes(data);
const get = (id: string) => all.find((t) => t.id === id)!;
const la = get("lto10la"),
  pa = get("lto10pa");

it("canonicalizes a complete choice by stable ID and rejects malformed pairs", () => {
  expect(normalize(new URLSearchParams(), data).toString()).toBe(
    "first=lto10la&second=lto10pa",
  );
  expect(
    normalize(new URLSearchParams("second=lto6&first=lto5"), data).toString(),
  ).toBe("first=lto5&second=lto6");
  for (const query of [
    "first=lto5",
    "first=lto1&second=lto5",
    "first=lto7&first=lto7",
    "first=lto9&second=lto5&x=3",
  ]) {
    expect(() => normalize(new URLSearchParams(query), data)).toThrow();
  }
});

it("separates nominal volume, estimated capacity at constant bytes per metre and full-read time", () => {
  const result = compare(la, pa);
  expect(volume(la)).toBeCloseTo(68.08);
  expect(volume(pa)).toBeCloseTo(67.65);
  expect(result.summary).toContain(
    "1.2 µm thinner and 302 m longer. It holds 10 TB more",
  );
  expect(result.estimate).toContain("38.75 TB");
  expect(result.read).toContain("6 h 56 min 40 s longer");
  expect(result.seconds).toBe(25000);
  expect(result.density).toContain("stays the same");
  const frozen = print(result);
  expect(frozen.notes.join(" ")).toContain("Hypothetical");
  expect(frozen.graphic).toContain("15,104 tracks");
  expect(frozen.graphic).toContain("1,337 m");
});

it("distinguishes equal length from equal dimensions", () => {
  const nine = compare(get("lto9"), la);
  expect(nine.summary).toContain(
    "the same thickness and the same length. It holds 12 TB more",
  );
  expect(nine.estimate).toBe("");
  expect(nine.read).toContain("8 h 20 min longer");
  expect(print(nine).notes.join(" ")).not.toContain("Hypothetical");
  expect(print(nine).notes.join(" ")).toContain("track density");
  expect(nine.first.tracks).toBe(8960);
  expect(print(nine).graphic).toContain('pathLength="70"');
  expect(print(nine).graphic).toContain('pathLength="118"');
  for (const tape of all) expect(tape.tracks % 128).toBe(0);
  expect(compare(get("lto5"), get("lto6")).summary).toContain(
    "0.3 µm thinner and the same length",
  );
});

it("preserves order, including repeated selections, for all 49 pairs", () => {
  expect(all).toHaveLength(7);
  for (const a of all)
    for (const b of all) {
      const c = compare(a, b);
      expect(c.seconds).toBeCloseTo(
        ((b.gb * a.rate - a.gb * b.rate) * 1000) / (a.rate * b.rate),
      );
      expect(c.summary.includes("Both selections")).toBe(a === b);
      expect(c.estimate === "").toBe(a.length === b.length);
      expect(c.read).not.toContain("60 s");
    }
});
