import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import { parse } from "./schema";

const data = parse(raw);

describe("Eurostat snapshot", () => {
  it("allows signed final uses but requires nonnegative totals", () => {
    expect(data.products[2024].MF2.CPA_C18.t).toBe(-80_483);
    const sample = structuredClone(data);
    sample.products[2010].MF21.TOTAL.t = -1;
    expect(() => parse(sample)).toThrow("Inconsistent product total");
  });

  it("checks totals across final uses and ores independently", () => {
    const sample = structuredClone(data);
    const row = sample.products[2010].MF221;
    row.CPA_F.t! += 100;
    expect(() => parse(sample)).toThrow("Inconsistent product total");
    row.TOTAL.t! += 100;
    expect(() => parse(sample)).toThrow("Inconsistent metal ore total");
  });

  it("checks national footprints against the EU product total in earlier years", () => {
    const sample = structuredClone(data);
    sample.countries[2010].FR.RMC.t! += 30;
    expect(() => parse(sample)).toThrow("Inconsistent national footprints");
  });

  it("keeps missing values and flags without filling in a remainder", () => {
    const sample = structuredClone(data);
    const row = sample.products[2010].MF21;
    row.CPA_C26 = { t: null, flags: "i" };
    row.TOTAL = { t: null, flags: "ei" };
    expect(parse(sample).products[2010].MF21).toEqual(row);
  });

  it("rejects unknown series, units, flags, and unsafe numeric values", () => {
    const sample = structuredClone(data);
    Object.assign(sample.products[2010], { MF22: sample.products[2010].MF21 });
    expect(() => parse(sample)).toThrow();
    const incomplete = structuredClone(data);
    Reflect.deleteProperty(incomplete.countries[2010], "BG");
    expect(() => parse(incomplete)).toThrow();
    expect(() => parse({ ...data, unit: "THS_T" })).toThrow();
    const invalid = structuredClone(data);
    for (const value of [
      { t: 1, flags: "x" },
      { t: 1.5, flags: "" },
      { t: 1e13, flags: "" },
      { t: -1, flags: "" },
    ]) {
      Object.assign(invalid.countries[2010].FR.DE, value);
      expect(() => parse(invalid)).toThrow();
    }
  });

  it("requires contiguous series and an independently reproducible cutoff", () => {
    expect(() => parse({ ...data, latestCommonYear: data.edition })).toThrow();
    const sample = structuredClone(data);
    delete sample.products[2012];
    expect(() => parse(sample)).toThrow("calendar");
    expect(() => parse({ ...data, retrieved: "9999-12-31" })).toThrow("Future");
    expect(() => parse({ ...data, retrieved: "2015-12-31" })).toThrow(
      "calendar",
    );
    expect(() => parse({ ...data, latestCommonYear: 2010 })).toThrow(
      "common year",
    );
  });

  it("only advances the cutoff when both tables are complete", () => {
    const next = structuredClone(data);
    const year = data.latestCommonYear;
    next.latestCommonYear = year - 1;
    next.edition = String(year - 1);
    expect(() => parse(next)).toThrow("common year");
    next.countries[year].FR.RMC.t = null;
    expect(parse(next).latestCommonYear).toBe(year - 1);
    next.countries = Object.fromEntries(
      Object.entries(next.countries).filter(([y]) => Number(y) < year),
    );
    expect(parse(next).latestCommonYear).toBe(year - 1);
  });
});
