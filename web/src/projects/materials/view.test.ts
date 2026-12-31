import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import { comparison, historyPlot } from "./history";
import {
  categoryCodes,
  constructionComparison,
  product,
  readState,
  years,
} from "./model";
import { parse } from "./schema";
import { exact, share } from "./format";
import { excavation, overview } from "./view";

const data = parse(raw);
const state = (query = "") =>
  readState(new URLSearchParams(query + "&year=2024"), data);

describe("EU final uses", () => {
  it("compares two construction ores with the entire vehicle footprint for the same year", () => {
    for (const year of years(data)) {
      const pair = constructionComparison(data, year)!;
      expect(pair.construction).toBeGreaterThan(pair.vehicles);
    }
    expect(excavation(data, state("metal=gold"))).not.toContain("construction");
    expect(excavation(data, state("category=CPA_C29"))).not.toContain(
      "construction",
    );
    expect(excavation(data, state())).toMatch(
      /2024.*96 million.*iron and copper.*all metal ores.*71 million/,
    );
    expect(excavation(data, state("year=2010"))).toMatch(
      /2010.*93 million.*67 million/,
    );
    const sample = structuredClone(data);
    sample.products[2010].MF21.CPA_F.t = null;
    expect(excavation(sample, state("year=2010"))).not.toContain("million");
  });

  it("includes each ore's leader, even outside the eight largest EU uses", () => {
    const { intro, chart, table, details } = overview(data, state());
    expect(intro).toMatch(/670\.00 Mt.*Construction.*124\.29 Mt.*18\.6%/);
    expect(overview(data, state("metal=gold")).intro).toMatch(
      /70.8%.*including jewellery/,
    );
    const uses = Array.from(
      chart.matchAll(/class="use" data-use="([^"]+)"/g),
      (match) => match[1],
    );
    expect(uses).toEqual([
      "CPA_F",
      "CPA_C29",
      "CPA_C31_32",
      "CPA_C28",
      "CPA_C25",
      "CPA_C27",
      "CPA_C26",
      "CPA_C10-12",
      "CPA_M72",
    ]);
    expect(chart.match(/class="winner/g)).toHaveLength(12);
    expect(chart.match(/tabindex="0"/g)).toHaveLength(1);
    expect(table.match(/data-row=/g)).toHaveLength(64);
    expect(table).toContain("124,286,046</td><td>18.6%");
    expect(details).toContain("Copper</th><td>22.8%</td><td>Construction");
    expect(details).toContain(
      "Lead</th><td>15.3%</td><td>Electrical equipment",
    );
  });

  it("separates other leaders from the top eight and retains their actual ranks", () => {
    const { chart, table } = overview(data, state("metal=copper&year=2020"));
    expect(chart).toMatch(/rank-break[\s\S]*<em>56<\/em>Mining and quarrying/);
    expect(chart.match(/data-leader=/g)).toHaveLength(12);
    expect(table).toContain('<td>9</td><th scope="row">Real estate');
  });

  it("uses each ore's published total for circle area regardless of the selected ore", () => {
    const { chart } = overview(data, state("metal=lead&category=CPA_C27"));
    expect(chart).toMatch(
      /data-ore="lead" data-use="CPA_C27"[^>]*tabindex="0"[^>]*winner active/,
    );
    const dot = chart.match(
      /data-ore="copper" data-use="CPA_F"[^>]*>\s*<i style="width:([\d.]+)%"/,
    );
    expect((Number(dot?.[1]) / 100) ** 2).toBeCloseTo(
      56_975_857 / 249_533_205,
      8,
    );
  });

  it("retains a selected negative contribution below the leading rows", () => {
    const { chart, table, details } = overview(
      data,
      state("metal=tin&category=CPA_B"),
    );
    expect(chart).toContain('data-use="CPA_B" aria-pressed="true"');
    expect(chart).toMatch(
      /data-ore="tin" data-use="CPA_B"[^>]*-20,496[^>]*>\s*−/,
    );
    expect(table).toContain(
      "Mining and quarrying</th><td>-20,496</td><td>-0.9%",
    );
    expect(details).toContain("Tin</th><td>-0.9%");
  });

  it("distinguishes zero, a small flagged estimate and a missing denominator", () => {
    const sample = structuredClone(data);
    const selection = state("metal=copper");
    const row = product(sample, selection);
    row.CPA_F = { t: 50, flags: "ei" };
    sample.products[2024].MF21.CPA_F.t = 0;
    sample.products[2024].MF225.TOTAL.t = null;
    const { chart, table } = overview(sample, selection);
    expect(chart).toContain("50 t");
    expect(chart).toMatch(
      /data-ore="iron" data-use="CPA_F"[^>]*>\s*0<\/button>/,
    );
    expect(chart).toMatch(
      /data-ore="tin" data-use="CPA_F"[^>]*>\s*—<\/button>/,
    );
    expect(table).toContain("50 (estimated, imputed)");
    expect(share(-0.000001)).toBe("-0.0001%");
    expect(exact({ t: null, flags: "i" })).toBe("Unavailable (imputed)");
  });

  it("withholds the winner when a use is missing despite a known total", () => {
    const sample = structuredClone(data);
    sample.products[2010].MF21.CPA_F.t = null;
    const { intro, chart, table, details } = overview(
      parse(sample),
      state("metal=iron&year=2010"),
    );
    expect(intro).toContain("No complete comparison");
    expect(intro).not.toContain("ranked first");
    expect(chart).not.toMatch(/data-ore="iron"[^>]*winner/);
    expect(chart.match(/class="winner/g)).toHaveLength(11);
    expect(table).toContain("Incomplete ranking");
    expect(details).toContain("Iron</th><td>—</td><td>—");
  });

  it("withholds leaders and keeps finite coordinates for an unreported ore", () => {
    const sample = structuredClone(data);
    const selection = state("metal=copper");
    const row = product(sample, selection);
    for (const code of categoryCodes) row[code].t = null;
    row.TOTAL.t = null;
    const { intro, chart, details } = overview(sample, selection);
    expect(intro).not.toContain("ranked first");
    expect(details).toContain("Copper</th><td>—</td><td>—");
    expect(chart).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe("annual footprint", () => {
  it("shows each year's own denominator and selects one year", () => {
    const chart = historyPlot(data, state("metal=copper"));
    expect(historyPlot(data, state(), false).match(/ disabled /g)).toHaveLength(
      15,
    );
    expect(chart.match(/ checked/g)).toHaveLength(1);
    expect(chart).toContain('value="2024" checked');
    expect(chart).toContain("2024 · 56,975,857 tonnes of gross ore · 22.8%");
    expect(chart).toContain("2010</th><td>56,527,327</td><td>21.7%");
  });

  it("tracks the same two silver uses through the crossing and the 2023 gap", () => {
    const selection = state("year=2017&metal=silver&category=CPA_C29");
    const { other, selected, series } = comparison(data, selection);
    expect(other).toBe("CPA_C31_32");
    expect(selected.a).toBeCloseTo(0.1613, 4);
    expect(selected.b).toBeCloseTo(0.1619, 4);
    expect(series.find((row) => row.year === 2023)?.a).toBeCloseTo(0.2719, 4);
    expect(comparison(data, { ...selection, year: 2024 }).other).toBe(other);
    expect(
      comparison(data, { ...selection, category: "CPA_C31_32" }).other,
    ).toBe("CPA_C29");
  });

  it("breaks both share lines where the total is missing and keeps known tonnage", () => {
    const sample = structuredClone(data);
    sample.products[2011].MF2.TOTAL.t = null;
    const { selected, plot } = comparison(sample, state("year=2011"));
    expect(selected.cell.t).not.toBeNull();
    expect(selected.a).toBeNull();
    expect(selected.b).toBeNull();
    expect(plot.match(/stroke-width="2.25" d="M30,[^"]*M150,/g)).toHaveLength(
      2,
    );
    expect(plot).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("draws no share path without denominators", () => {
    const sample = structuredClone(data);
    for (const row of Object.values(sample.products)) row.MF2.TOTAL.t = null;
    const { plot } = comparison(sample, state());
    expect(plot).not.toMatch(/NaN|Infinity|undefined|null/);
    expect(plot.match(/stroke-width="2.25" d=""/g)).toHaveLength(2);
  });

  it("puts negative values below the same zero line as positive values", () => {
    const sample = structuredClone(data);
    const selection = state("metal=tin&category=CPA_B");
    for (const year of Object.values(sample.products)) year.MF225.CPA_B.t = 0;
    sample.products[2010].MF225.CPA_B.t = 300;
    sample.products[2024].MF225.CPA_B.t = -100;
    const chart = historyPlot(sample, selection);
    expect(chart).toContain("negative contribution");
    expect(chart).toContain("--base:25%");
    expect(chart).toContain("bottom:25%;height:75%");
    expect(chart).toContain("bottom:0%;height:25%");
    expect(chart).toContain("2024</th><td>-100</td>");
  });

  it("keeps a missing year distinct from zero even with no visible bars", () => {
    const sample = structuredClone(data);
    for (const year of Object.values(sample.products)) year.MF2.CPA_F.t = 0;
    sample.products[2011].MF2.CPA_F.t = null;
    const chart = historyPlot(sample, state());
    expect(chart).toContain("2010</th><td>0</td><td>0.0%");
    expect(chart).toContain("2011</th><td>Unavailable</td><td>—");
    expect(historyPlot(sample, state("year=2011"))).toContain(
      "Share unavailable",
    );
    expect(chart).not.toMatch(/NaN|Infinity/);
  });
});
