import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import {
  country,
  countryScale,
  detailScale,
  fullScale,
  gapScale,
  product,
  ratio,
  readState,
  writeState,
  years,
} from "./model";
import { parse } from "./schema";

const data = parse(raw);
const read = (query = "") => readState(new URLSearchParams(query), data);

describe("materials edition", () => {
  it("keeps the unillustrated uses in the denominator", () => {
    const row = product(data, read("metal=copper&year=2024"));
    expect(row.CPA_F.t).toBe(56_975_857);
    expect(row.groups.t).toBe(43_598_045);
    expect(row.gap.t).toBe(13_377_812);
    expect(row.other.t).toBe(148_959_303);
    expect(ratio(row.other, row.TOTAL)).toBeCloseTo(0.597, 3);
    expect(product(data, read("metal=iron&year=2024")).gap.t).toBe(-4_275_951);
    expect(product(data, read("metal=nickel&year=2024")).gap.t).toBe(64_976);
  });

  it("keeps flags and separates missing values from zero", () => {
    const { DE, RMC } = country(
      data,
      read("view=countries&country=FR&year=2024"),
    );
    expect(DE).toEqual({ t: 155_993, flags: "" });
    expect(RMC).toEqual({ t: 91_738_114, flags: "i" });
    expect(ratio(RMC, DE)).toBeCloseTo(588.1, 1);
    const missing = { t: null, flags: "" } as const;
    const zero = { t: 0, flags: "" } as const;
    expect(ratio(zero, RMC)).toBe(0);
    expect(ratio(RMC, zero)).toBeNull();
    expect(ratio(missing, DE)).toBeNull();
    expect(ratio(RMC, missing)).toBeNull();
  });

  it("requires the union of flags even when a missing term prevents a sum", () => {
    const sample = structuredClone(data);
    const row = sample.products[2010].MF21;
    row.CPA_C26 = { t: null, flags: "i" };
    row.CPA_C27.flags = "e";
    expect(() => parse(sample)).toThrow("Inconsistent product");
    for (const cell of [row.groups, row.gap, row.other]) {
      cell.t = null;
      cell.flags = "ei";
    }
    expect(parse(sample).products[2010].MF21.groups).toEqual({
      t: null,
      flags: "ei",
    });
    row.gap.flags = "i";
    expect(() => parse(sample)).toThrow("Inconsistent product");
  });

  it("rejects a negative remainder and inconsistent totals", () => {
    const sample = structuredClone(data);
    const row = sample.products[2010].MF221;
    row.other.t = 0;
    expect(() => parse(sample)).toThrow("Inconsistent product");
    row.TOTAL.t = 0;
    row.other.t = -row.CPA_F.t! - row.groups.t!;
    expect(() => parse(sample)).toThrow();
  });

  it("rejects unknown series, units, flags, and unsafe numeric values", () => {
    const sample = structuredClone(data);
    Object.assign(sample.products[2010], { MF2: sample.products[2010].MF21 });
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
    ]) {
      Object.assign(invalid.countries[2010].FR.DE, value);
      expect(() => parse(invalid)).toThrow();
    }
  });

  it("requires contiguous series and an independently reproducible cutoff", () => {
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

describe("shared materials views", () => {
  it("defaults to copper in the latest common year", () => {
    expect(read()).toEqual({
      view: "products",
      metal: "copper",
      country: "FR",
      year: data.latestCommonYear,
      zoom: false,
    });
    expect(years(data)[0]).toBe(2010);
    expect(years(data).at(-1)).toBe(data.latestCommonYear);
    expect(writeState(read("year=2024")).toString()).toBe(
      "view=products&metal=copper&year=2024",
    );
  });

  it.each([
    "view=products&metal=iron&year=2010",
    "view=products&metal=nickel&year=2013&zoom=1",
    "view=products&metal=aluminium&year=2020",
    "view=countries&country=BG&year=2010",
  ])("round trips %s", (query) => {
    expect(writeState(read(query)).toString()).toBe(query);
  });

  it("ignores unsupported states and settings from the other view", () => {
    expect(read("year=2009&metal=__proto__&zoom=1")).toEqual(read());
    expect(read("year=2e3&view=bad&metal=constructor")).toEqual(read());
    expect(read("year=9999&country=IT&zoom=1")).toEqual(read());
    expect(read("view=countries&country=toString&metal=nickel&zoom=1")).toEqual(
      read("view=countries"),
    );
    expect(read("view=countries&year=" + (data.latestCommonYear + 1))).toEqual(
      read("view=countries"),
    );
  });
});

describe("comparison scales", () => {
  it("holds the same axis across years and both sides of each chart", () => {
    expect(fullScale(data)).toBe(70_000_000);
    expect(detailScale(data, "aluminium")).toBe(13_000_000);
    expect(detailScale(data, "nickel")).toBe(5_000_000);
    expect(gapScale(data, "iron")).toBe(13_900_000);
    expect(countryScale(data)).toBe(120_000_000);
  });

  it("does not let a future partial year or a missing quantity distort the scale", () => {
    const sample = structuredClone(data);
    sample.countries[data.latestCommonYear + 1] = structuredClone(
      sample.countries[2010],
    );
    sample.countries[data.latestCommonYear + 1].FR.DE.t = 1e12;
    expect(countryScale(sample)).toBe(countryScale(data));
    for (const year of years(sample)) sample.products[year].MF222.gap.t = null;
    expect(gapScale(sample, "nickel")).toBe(100_000);
  });
});
