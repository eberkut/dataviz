import { expect, it } from "vitest";
import raw from "../../../../data/figaro/figaro.json";
import { traceScale, country, money, parseSnapshot, select } from "./model";
import { defaults, industries, parts, years, type State } from "./state";

const data = parseSnapshot(raw);
const view = (options: Partial<State> = {}) =>
  select(data, { ...defaults, ...options });
const vehicles = raw.accounts["2024"].C29;
const opening = {
  edition: raw.edition,
  accounts: { "2024": { C29: vehicles } },
};

it("requires the exact edition or its complete opening projection", () => {
  const projected = parseSnapshot(opening, true);
  expect(select(projected, defaults)).toEqual(view());
  expect(() => select(projected, { ...defaults, year: "2022" })).toThrow(
    /unavailable/,
  );
  expect(() => parseSnapshot(opening)).toThrow();
  expect(() => parseSnapshot(raw, true)).toThrow();
  for (const invalid of [
    { ...opening, edition: "2025" },
    { ...opening, accounts: { "2023": { C29: vehicles } } },
    { ...opening, accounts: { "2024": { C24: vehicles } } },
    ...[
      undefined,
      { outputBn: 0 },
      { tax: vehicles.AT.tax + 0.000002 },
      { direct: vehicles.AT.va.AT + 1 },
      { direct: -1 },
      { d1: {} },
      { va: { ...vehicles.AT.va, WRL_REST: undefined } },
    ].map((patch) => ({
      ...opening,
      accounts: {
        "2024": {
          C29: { ...vehicles, AT: patch && { ...vehicles.AT, ...patch } },
        },
      },
    })),
  ])
    expect(() => parseSnapshot(invalid, true)).toThrow();
});

it("closes every unrounded account and preserves small producers and signed taxes", () => {
  const rows = years.flatMap((year) =>
    Object.keys(industries).flatMap(
      (industry) => view({ year, industry }).rows,
    ),
  );
  expect(rows).toHaveLength(729);
  expect(rows.filter((row) => row.tax < 0)).toHaveLength(6);
  expect(rows.filter((row) => row.outputBn < 5)).toHaveLength(374);
  for (const row of rows) {
    expect(
      Math.abs(parts.reduce((sum, key) => sum + row[key], row.tax) - 100),
    ).toBeLessThan(0.000001);
    expect(row.foreign).toHaveLength(48);
    expect(
      row.foreign.every(({ code }) => code !== row.code && code !== "WRL_REST"),
    ).toBe(true);
    expect(row.away).toBeGreaterThan(row.va.WRL_REST);
  }
});

it("uses the equal-country mean, then sums before rounding through both changes of leader", () => {
  expect(view().producer).toBeNull();
  expect(view().mean.direct).toBeCloseTo(25.330758594, 8);
  const at = view({ producer: "AT" }).producer!;
  const es = view({ producer: "ES" }).producer!;
  expect(parts.map((key) => money(at[key]))).toEqual([
    "€23.17",
    "€13.76",
    "€39.94",
    "€21.13",
  ]);
  expect(parts.map((key) => money(es[key]))).toEqual([
    "€18.12",
    "€34.36",
    "€22.07",
    "€23.37",
  ]);
  expect(
    [at.domestic, es.domestic, at.withinEU, es.withinEU].map(money),
  ).toEqual(["€36.93", "€52.47", "€76.87", "€74.54"]);
  expect(at.withinEU - at.va.DE).toBeLessThan(es.withinEU - es.va.DE);
});

it("finds the named foreign leaders while keeping the residual separate", () => {
  const leads = (industry: string) =>
    ["DE", "CN", "US"].map(
      (code) =>
        view({ industry }).rows.filter((row) =>
          row.foreign.some((item) => item.rank === 1 && item.code === code),
        ).length,
    );
  expect(leads("C29")).toEqual([20, 3, 2]);
  expect(leads("C13-15")).toEqual([9, 10, 3]);
  const rows = Object.keys(industries).flatMap(
    (industry) => view({ industry }).rows,
  );
  expect(
    rows.filter((row) =>
      row.foreign.every(({ amount }) => amount < row.va.WRL_REST),
    ),
  ).toHaveLength(120);
});

it("traces China while retaining Estonia's electronics account", () => {
  const state = { industry: "C26", producer: "EE" };
  const row = view({ ...state, view: "connections", origin: "CN" }).producer!;
  expect(row).toEqual(view(state).producer);
  expect(row.foreign[0].code).toBe("CN");
  expect([row.va.CN, row.va.FI].map(money)).toEqual(["€11.69", "€5.43"]);
});

it("includes tied fifth places in code order, then resumes at seventh", () => {
  const { foreign } = view({ industry: "C21", producer: "EL" }).producer!;
  expect(foreign.filter((item) => item.rank <= 5)).toHaveLength(6);
  expect(
    foreign
      .slice(4, 7)
      .map(({ code, amount, rank, tied }) => [code, money(amount), rank, tied]),
  ).toEqual([
    ["FR", "€0.70", 5, true],
    ["IT", "€0.70", 5, true],
    ["NL", "€0.69", 7, false],
  ]);
  expect(foreign[4].amount).toBeLessThan(foreign[5].amount);
});

it("sorts accounts independently of the mean and places the origin's own row last", () => {
  expect(["EL", "UK", "WRL_REST"].map(country)).toEqual([
    "Greece",
    "United Kingdom",
    "Rest of the world",
  ]);
  expect(view().rows[0].code).toBe("AT");
  const descending = view({ sort: "direct", desc: true });
  expect(descending.mean).toEqual(view().mean);
  expect(descending.rows.map((r) => r.direct)).toEqual(
    view()
      .rows.map((r) => r.direct)
      .sort((a, b) => b - a),
  );
  for (const desc of [true, false]) {
    const { rows } = view({ sort: "origin", origin: "DE", desc });
    expect(rows.at(-1)?.code).toBe("DE");
    expect(rows[0].va.DE > rows[1].va.DE).toBe(desc);
  }
  const tied = structuredClone(data);
  for (const account of Object.values(tied.accounts["2024"].C29))
    account.outputBn = 1;
  expect(
    select(tied, { ...defaults, sort: "outputBn", desc: true })
      .rows.slice(0, 3)
      .map((r) => r.code),
  ).toEqual(["AT", "BE", "BG"]);
});

it("uses the same scale for all producers, even when every amount is zero", () => {
  const { rows } = structuredClone(view());
  for (const r of rows) r.va.ME = 0;
  expect(traceScale(rows, "ME")).toBe(1);
});
