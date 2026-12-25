import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import {
  categoryCodes,
  codes,
  countries,
  country,
  countryScale,
  product,
  leaderChanges,
  ranked,
  ratio,
  readState,
  writeState,
  years,
} from "./model";
import { parse } from "./schema";

const data = parse(raw);
const read = (query = "") => readState(new URLSearchParams(query), data);

describe("EU final uses", () => {
  it("uses the published total and ranks each final use separately", () => {
    const state = read("year=2024");
    const row = product(data, state);
    expect(row.TOTAL.t).toBe(669_999_795);
    expect(ratio(row.CPA_F, row.TOTAL)).toBeCloseTo(0.1855, 4);
    expect(Object.keys(codes)).toHaveLength(13);
    expect(Object.keys(countries)).toHaveLength(27);
    expect(categoryCodes).toHaveLength(64);
    const ranking = ranked(data, state);
    expect(ranking).toHaveLength(64);
    expect(ranking.slice(0, 2)).toEqual([
      { code: "CPA_F", cell: { t: 124_286_046, flags: "" } },
      { code: "CPA_C29", cell: { t: 71_476_506, flags: "" } },
    ]);
    expect(ranked(data, read("metal=lead&year=2024"))[0].code).toBe("CPA_C27");
    expect(ranked(data, read("metal=tin&year=2024"))[0].code).toBe("CPA_C26");
  });

  it("counts consecutive changes in lead without inferring ranks from gaps or ties", () => {
    expect(leaderChanges(data, "silver")).toBe(5);
    expect(leaderChanges(data, "uranium")).toBe(4);
    expect(leaderChanges(data, "all")).toBe(0);
    const sample = structuredClone(data);
    sample.products[2018].MF2262.CPA_U.t = null;
    expect(leaderChanges(sample, "silver")).toBeNull();
    sample.products[2018].MF2262.CPA_U.t = 0;
    const silver = sample.products[2022].MF2262;
    silver.CPA_C29.t = silver.CPA_C31_32.t;
    expect(leaderChanges(sample, "silver")).toBeNull();
  });

  it("ranks signed values below zero, then missing values in CPA order", () => {
    const sample = structuredClone(data);
    const state = read("year=2024");
    const row = product(sample, state);
    row.CPA_A01.t = null;
    row.CPA_F.t = null;
    expect(
      ranked(sample, state)
        .slice(-5)
        .map(({ code }) => code),
    ).toEqual(["CPA_U", "CPA_M73", "CPA_C18", "CPA_A01", "CPA_F"]);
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
});
describe("shared materials views", () => {
  it("defaults to all metal ores in the latest common year", () => {
    expect(read()).toEqual({
      view: "products",
      metal: "all",
      country: "FR",
      year: data.latestCommonYear,
      category: "CPA_F",
    });
    expect(years(data)[0]).toBe(2010);
    expect(years(data).at(-1)).toBe(data.latestCommonYear);
    expect(writeState(read("year=2024")).toString()).toBe(
      "view=products&metal=all&year=2024",
    );
  });

  it.each([
    "view=products&metal=iron&year=2010",
    "view=products&metal=nickel&year=2013&category=CPA_C29",
    "view=products&metal=aluminium&year=2020",
    "view=countries&country=BG&year=2010",
    "view=countries&country=EL&year=2010",
    "view=products&metal=gold&year=2015&category=CPA_C10-12",
  ])("round trips %s", (query) => {
    expect(writeState(read(query)).toString()).toBe(query);
  });

  it("preserves old ore selections when removing the obsolete zoom flag", () => {
    expect(read("metal=nickel&year=2013&zoom=1")).toEqual(
      read("metal=nickel&year=2013"),
    );
    expect(read("category=TOTAL")).toEqual(read());
    expect(read("category=__proto__")).toEqual(read());
    expect(read("view=countries&category=CPA_C27")).toEqual(
      read("view=countries"),
    );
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

describe("country scale", () => {
  it("holds the same axis across years and ignores partial future years", () => {
    expect(countryScale(data)).toBe(180_000_000);
    const sample = structuredClone(data);
    sample.countries[data.latestCommonYear + 1] = structuredClone(
      sample.countries[2010],
    );
    sample.countries[data.latestCommonYear + 1].FR.DE.t = 1e12;
    sample.countries[2010].FR.DE.t = null;
    sample.countries[2010].FR.RMC.t = null;
    expect(countryScale(sample)).toBe(countryScale(data));
  });
});
