import { describe, expect, it } from "vitest";
import raw from "../../../../data/ports/ports.json";
import {
  contrast,
  crossover,
  countryName,
  createModel,
  parseSnapshot,
  quarter,
  type Port,
} from "./model";
import { parameters, parseState } from "./state";

const data = parseSnapshot(raw);
const { select, years, countries, defaults } = createModel(data);
const shared = (query: string) =>
  select(parseState(new URLSearchParams(query)));

describe("quarterly records", () => {
  it("holds the disputed port out of every annual comparison", () => {
    expect(data.ports.flatMap((port) => Object.keys(port.years))).toHaveLength(
      1693,
    );
    const annual = years.map(
      (year) => select({ scope: "all", floor: 0, year }).rows,
    );
    expect(annual.at(-1)).toHaveLength(181);
    const codes = new Set(annual.flat().map((row) => row.code));
    expect(codes.size).toBe(234);
    expect(codes.has("FI_0FI002")).toBe(false);
  });

  it("distinguishes no traffic from zero empty traffic in each direction", () => {
    const quarters = data.ports.flatMap((port) =>
      Object.values(port.years).flat(),
    );
    const missing = quarters
      .map(quarter)
      .filter((q) => q.arriving === null || q.departing === null);
    expect(missing).toHaveLength(7);
    expect(missing.filter((q) => q.overall === null)).toHaveLength(4);
    expect(quarter([0, 0, 20, 0])).toEqual({
      overall: 0,
      arriving: null,
      departing: 0,
    });
    expect(quarter([2, 2, 0, 0])).toEqual({
      overall: 100,
      arriving: 100,
      departing: null,
    });
  });

  it("rejects malformed, unordered and incomplete editions", () => {
    const [port] = data.ports;
    const valid = [1, 0, 2, 1];
    const sample = (q: number[][]) => ({ ...port, years: { 2017: q } });
    const one = sample(Array(4).fill(valid));
    const edition = "2017-2017";
    for (const bad of [
      { ...one, code: "<bad>" },
      { ...one, years: {} },
      sample([valid]),
      sample(Array(4).fill([1, 0, 2, 3])),
      sample(Array(4).fill([0, 0, 1, 1])),
      sample(Array(4).fill([1, 1, 0, 0])),
    ])
      expect(() => parseSnapshot({ edition, ports: [bad] })).toThrow();
    expect(() => parseSnapshot({ edition, ports: [one, one] })).toThrow(
      /codes/,
    );
    expect(() => parseSnapshot({ edition, ports: [port] })).toThrow(/calendar/);
    expect(() =>
      parseSnapshot({
        edition,
        ports: [
          { ...one, years: { 2016: one.years[2017], 2017: one.years[2017] } },
        ],
      }),
    ).toThrow(/calendar/);
  });
});

describe("annual selection and comparisons", () => {
  it("orders the quay by overall rates and finds similarly empty ports with opposite gaps", () => {
    const { rows } = select();
    expect(rows).toHaveLength(71);
    expect(rows.filter((row) => Math.abs(row.gap) >= 20)).toHaveLength(31);
    const codes = rows.map((row) => row.code);
    expect(
      select({ split: false, weight: "pooled" }).rows.map((row) => row.code),
    ).toEqual(codes);
    const [a, b] = contrast(rows)!;
    expect([a.code, b.code]).toEqual(["ES_2ESALC", "PT_0PTCNL"]);
    expect(Math.abs(a.overall - b.overall)).toBeCloseTo(0.024816, 6);
    expect(a.counts).toEqual([96276, 62996, 97144, 18780]);
    expect(select({ port: a.code }).peer).toEqual(b);
    expect(select({ port: a.code, peer: b.code }).state.peer).toBe(b.code);
    const town = select({ port: "IT_0ITCVV" }).port!;
    expect(town.counts[1]).toBeGreaterThan(town.counts[3]);
    expect(town.arriving).toBeLessThan(town.departing);
  });

  it("keeps cases exactly at the minimum volume and 20-point gap", () => {
    const year = Array(4).fill([12_500, 6_250, 12_500, 3_750]);
    const next = createModel(
      parseSnapshot({
        edition: "2017-2018",
        ports: [
          {
            code: "ES_0ESAAA",
            name: "A",
            years: { 2017: year, 2018: Array(4).fill([15, 7, 15, 4]) },
          },
        ],
      }),
    );
    expect(next.select({ year: 2017 }).rows[0].total).toBe(100_000);
    const latest = next.select({ floor: 0 });
    expect(latest.state.year).toBe(2018);
    expect(latest.rows[0].gap).toBe(20);
  });

  it("resolves equal distances by code and equal contrasts by gap", () => {
    function port(code: string, incoming: number, outgoing: number): Port {
      return {
        code,
        name: code,
        years: { 2017: Array(4).fill([100, incoming, 100, outgoing]) },
      };
    }
    const ports = [
      port("ES_0ESAAA", 15, 47),
      port("ES_0ESBBB", 10, 48),
      port("ES_0ESCCC", 40, 20),
      port("ES_0ESDDD", 45, 15),
    ];
    const model = createModel({ edition: "2017-2017", ports });
    const { rows, peer } = model.select({ port: "ES_0ESCCC", floor: 0 });
    expect(peer?.code).toBe("ES_0ESDDD");
    expect(contrast(rows)?.map((r) => r.code)).toEqual([
      "ES_0ESDDD",
      "ES_0ESBBB",
    ]);
    const tied = createModel({
      edition: "2017-2017",
      ports: ports.slice(0, 3),
    });
    expect(tied.select({ port: "ES_0ESCCC", floor: 0 }).peer?.code).toBe(
      "ES_0ESAAA",
    );
  });

  it("restores both weights and floors for Spain", () => {
    const equal = shared("country=ES&year=2025");
    expect(equal.rows).toHaveLength(13);
    expect(equal.rows.filter((row) => row.gap > 0)).toHaveLength(9);
    expect(equal.summary!.arriving).toBeCloseTo(40.3);
    expect(equal.summary!.departing).toBeCloseTo(22.86);
    const pooled = select({ ...equal.state, weight: "pooled" });
    expect(pooled.summary).toEqual(equal.alternative);
    expect(pooled.alternative).toEqual(equal.summary);
    expect(pooled.history.map((h) => h.alternative)).toEqual(
      equal.history.map((h) => h.summary),
    );
    expect(pooled.summary!.arriving).toBeCloseTo(24.0);
    expect(pooled.summary!.departing).toBeCloseTo(25.08);
    for (const { state } of [equal, pooled]) {
      const reduced = select({ ...state, floor: 250000 });
      expect(reduced.rows).toHaveLength(9);
      expect(reduced.summary!.gap).toBeLessThan(0);
      expect(shared(parameters(reduced.state).toString())).toEqual(reduced);
    }
  });

  it("keeps a balanced panel independent of the focus year and annual sample", () => {
    const pooled = select({ weight: "pooled" });
    expect(pooled.panelSize).toBe(58);
    const equal = select();
    expect(pooled.historyPeak).toBe(equal.historyPeak);
    expect(pooled.historyLow).toBe(equal.historyLow);
    const rates = [...equal.history, ...pooled.history].flatMap(
      ({ summary }) => [summary!.arriving, summary!.departing],
    );
    expect(equal.historyLow).toBe(Math.min(...rates));
    expect(equal.historyPeak).toBe(Math.max(...rates));
    expect(select({ weight: "pooled", year: 2017 }).history).toEqual(
      pooled.history,
    );
    const first = pooled.history[0].summary!;
    const last = pooled.history.at(-1)!.summary!;
    expect(first.arriving).toBeCloseTo(18.26);
    expect(first.departing).toBeCloseTo(14.51);
    expect(last.arriving).toBeCloseTo(16.73);
    expect(last.departing).toBeCloseTo(24.28);
    expect(crossover(pooled)).toBe(2022);
    expect(crossover(equal)).toBe(2024);
    expect(crossover(select({ country: "BG" }))).toBe(2025);
    expect(crossover(select({ country: "IT" }))).toBeUndefined();
    const without = createModel({
      ...data,
      ports: data.ports.filter((port) => port.code !== "NL_0NLRTM"),
    });
    expect(without.select().panelSize).toBe(57);
    expect(crossover(without.select(), "pooled")).toBe(2023);
  });

  it("does not substitute rotating samples or invent a second port", () => {
    const single = select({ country: "CY", port: "CY_0CYLMS" });
    expect(single.rows).toHaveLength(1);
    expect(single.port).not.toBeNull();
    expect(single.peer).toBeNull();
    expect(contrast(single.rows)).toBeNull();
    const belgium = select({ country: "BE" });
    expect(belgium.rows.length).toBeGreaterThan(0);
    expect(belgium.panelSize).toBe(0);
    expect(crossover(belgium)).toBeUndefined();
    expect(belgium.historyPeak).toBe(0);
    expect(belgium.historyLow).toBe(0);
    expect(belgium.history.every((row) => row.summary === null)).toBe(true);
    expect(select({ country: "GB", scope: "all" }).summary).toBeNull();
  });
});

describe("shared selections", () => {
  it("uses ISO country labels without rewriting reporting codes", () => {
    expect(countries("eu")).toContain("GR");
    expect(countries("eu")).not.toContain("GB");
    expect(countries("all")).toContain("GB");
    expect(countryName("GR")).toBe("Greece");
    const selection = shared(
      "scope=all&country=GB&year=2019&floor=0&split=0&history=1&weight=pooled",
    );
    expect(selection.rows[0].code).toMatch(/^UK_/);
    expect(selection.state).toMatchObject({
      scope: "all",
      country: "GB",
      year: 2019,
      floor: 0,
      split: false,
      history: true,
      weight: "pooled",
    });
    expect(shared(parameters(selection.state).toString())).toEqual(selection);
  });

  it("retains explicit pins, drops ineligible pins and leaves the nearest suggestion unpinned", () => {
    const params = "port=ES_2ESALC&peer=PT_0PTCNL";
    const original = shared(params);
    expect(parameters(original.state).toString()).toBe("year=2025&" + params);
    const filtered = select({ ...original.state, country: "ES" });
    expect(filtered.state.peer).toBe("");
    expect(filtered.peer?.country).toBe("ES");
    expect(shared("port=ES_2ESALC&peer=ES_2ESALC").state.peer).toBe("");
    expect(shared(params + "&floor=1000000").state).toMatchObject({
      port: "",
      peer: "",
    });
  });

  it("rejects unsupported URL values and resolves the edition's latest year", () => {
    expect(shared("").state).toEqual(defaults);
    expect(
      shared(
        "year=3000&scope=wrong&country=NO&floor=-1&port=bad&peer=bad&history=true&weight=bad&split=false",
      ).state,
    ).toEqual(defaults);
    expect(shared("year=2e3&floor=1e6").state).toEqual(defaults);
    expect(parameters(defaults).toString()).toBe("year=2025");
  });
});
