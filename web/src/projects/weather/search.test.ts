import fixture from "../../../../tests/fixtures/weather/manifest.json";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { comparison, readState, study } from "./model";
import {
  completeDays,
  distance,
  normalize,
  placeSearch,
  supportFor,
  type Place,
} from "./search";
import { gridSize } from "./stations";

const { sites } = fixture;
const initial = readState(
  new URLSearchParams(),
  sites.map((s) => s.id),
);

describe("station availability", () => {
  it("packs complete local days across byte boundaries, including provisional rain", () => {
    const grid = new Uint8Array(gridSize).fill(4);
    grid[0] = 0;
    grid[90 * 8 - 1] = 0;
    grid[90 * 9] = 0;
    const days = completeDays(grid);
    expect(days).toHaveLength(914);
    expect(days[0]).toBe(0b01111110);
    expect(days[1]).toBe(0b11111101);
    expect(days.at(-1)).toBe(1);
  });

  it("includes the exact 80% threshold but still requires ten different years", () => {
    const grid = new Uint8Array(gridSize).fill(1);
    // Withhold the first four years, then one slot on 10 January 2010.
    grid.fill(0, 0, 1461 * 90);
    const support = supportFor(initial);
    const atLimit = { ...sites[0], days: completeDays(grid) };
    expect(support(atLimit)).toEqual({
      complete: 112,
      total: 140,
      years: 16,
      eligible: true,
    });
    grid[1470 * 90] = 0;
    expect(support({ ...sites[0], days: completeDays(grid) })).toMatchObject({
      complete: 111,
      eligible: false,
    });
    expect(supportFor({ date: "02-29", days: 1 })(atLimit)).toEqual({
      complete: 4,
      total: 5,
      years: 4,
      eligible: false,
    });
  });

  const records = sites.map((site) => {
    const grid = gunzipSync(
      readFileSync("../tests/fixtures/weather/" + site.file),
    );
    return { grid, site: { ...site, days: completeDays(grid) } };
  });
  const a = records.find(({ site }) => site.id === "29163003")!;
  const b = records.find(({ site }) => site.id === "22016001")!;

  it("withholds the comparison when both places qualify separately but share only 111 dates", () => {
    const support = supportFor(initial);
    expect(support(a.site).eligible).toBe(true);
    expect(support(b.site).eligible).toBe(true);
    expect(supportFor(initial, a.site)(b.site)).toMatchObject({
      total: 140,
      complete: 111,
      eligible: false,
    });
  });

  it.each(["01-10", "02-26", "02-29", "03-28", "07-14", "10-25", "12-31"])(
    "matches the full grids for single days and weeks from %s",
    (date) => {
      for (const days of [1, 7] as const) {
        const state = { ...initial, date, days };
        const reference = study(a.grid, state);
        const single = supportFor(state);
        const shared = supportFor(state, a.site);
        for (const { grid, site } of records) {
          const result = study(grid, state);
          expect(single(site)).toEqual(result.coverage);
          expect(shared(site)).toEqual(comparison(reference, result).coverage);
        }
      }
    },
  );
});

describe("local place search", () => {
  const places: Place[] = [
    ["29120", "Lanvéoc", ["29160"], -4.44, 48.28],
    ["29042", "Crozon", ["29160"], -4.49, 48.24],
    ["75116", "Paris 16e Arrondissement", ["75016", "75116"], 2.26, 48.86],
    ["75056", "Paris", [], 2.35, 48.86],
    ["97416", "Saint-Pierre", ["97410"], 55.48, -21.34],
    ["97502", "Saint-Pierre", ["97500"], -56.18, 46.78],
    ["62826", "Le Touquet-Paris-Plage", ["62520"], 1.59, 50.52],
  ];
  const find = placeSearch(places);
  it("accepts accents, abbreviations, ligatures and punctuation", () => {
    expect(normalize("  Ste–Hélène, l’Œuvre  ")).toBe("sainte helene l oeuvre");
    expect(find("lanveoc")).toEqual([places[0]]);
    expect(find("St Pierre")).toEqual([places[4], places[5]]);
    expect(find("p")).toEqual([]);
    expect(find("")).toEqual([]);
  });
  it("keeps all shared postcodes and resolves both postcodes for a district", () => {
    expect(find("29160")).toEqual([places[1], places[0]]);
    expect(find("75016")).toEqual([places[2]]);
    expect(find("75116")).toEqual([places[2]]);
    expect(find("751")).toEqual([places[2]]);
    expect(find("16")).toEqual([]);
  });
  it("orders exact matches before prefixes and substrings", () => {
    expect(find("Paris")).toEqual([places[3], places[2], places[6]]);
  });
});

it("measures kilometres along the shorter arc across the antimeridian", () => {
  const site = { ...sites[0], longitude: 179, latitude: 0 };
  expect(distance([179, 0], site)).toBe(0);
  expect(distance([-179, 0], site)).toBeCloseTo(222.39, 2);
  expect(distance([-1, 0], site)).toBeCloseTo(20015.09, 2);
});
