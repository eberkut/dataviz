import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import { product, readState } from "./model";
import { parse } from "./schema";
import {
  breakdown,
  comparisonNote,
  countryFocus,
  countryTable,
  excavation,
  finding,
  headline,
  historyPlot,
  introduction,
  productTable,
  zoomPanel,
} from "./view";

const data = parse(raw);
const state = (query: string) => readState(new URLSearchParams(query), data);
const copper = state("year=2024");
const iron = state("year=2024&metal=iron");
const nickel = state("year=2012&metal=nickel&zoom=1");

describe("EU final demand", () => {
  it("uses the full footprint for the opening amount and all three shares", () => {
    expect(headline(copper)).toContain("EU demand");
    expect(introduction(data, copper)).toMatch(
      /2024.*249\.5 million tonnes.*copper/,
    );
    const parts = breakdown(product(data, copper));
    expect(parts).toMatch(
      /Construction.*22\.8%.*Three groups.*17\.5%.*Other final uses.*59\.7%/s,
    );
    expect(finding(data, copper)).toMatch(
      /Construction.*13\.38 million tonnes more/,
    );
    expect(comparisonNote(data, copper)).toBe("");
    expect(excavation(data, copper)).not.toContain("copper-mark");
  });

  it("explains the iron reversal against two same-year copper depths", () => {
    expect(finding(data, iron)).toMatch(
      /three groups.*4\.28 million tonnes more/i,
    );
    const scene = excavation(data, iron);
    expect(scene.match(/class="copper-mark"/g)).toHaveLength(2);
    expect(scene).toMatch(/copper in 2024.*56\.98.*43\.60/);
    expect(comparisonNote(data, iron)).toMatch(/17\.78 Mt less.*0\.13 Mt less/);
  });

  it("does not round a small change to zero or describe equality as an increase", () => {
    const sample = structuredClone(data);
    const initial = product(sample, copper);
    const changed = product(sample, iron);
    changed.CPA_F.t = initial.CPA_F.t;
    changed.groups.t = initial.groups.t! + 1;
    expect(comparisonNote(sample, iron)).toMatch(/unchanged.*1 t more/);
    changed.groups.t = changed.CPA_F.t! + 999;
    changed.gap = { t: -999, flags: "ei" };
    expect(finding(sample, iron)).toMatch(
      /999 tonnes more.*estimated, imputed/,
    );
  });

  it("omits a comparison when either ore lacks a measurement", () => {
    for (const ore of [copper, iron]) {
      for (const field of ["CPA_F", "groups"] as const) {
        const sample = structuredClone(data);
        product(sample, ore)[field].t = null;
        expect(comparisonNote(sample, iron)).toBe("");
        if (ore === copper)
          expect(excavation(sample, iron)).not.toContain("copper-mark");
      }
    }
  });

  it("withholds shares and leaves a missing inset bar empty", () => {
    const sample = structuredClone(data);
    const row = product(sample, nickel);
    row.CPA_F.t = row.gap.t = row.other.t = null;
    expect(finding(sample, nickel)).toContain("missing");
    expect(breakdown(row)).not.toContain("%");
    expect(zoomPanel(sample, nickel)).toContain(
      'class="track"></div>Construction<b>Unavailable',
    );
    expect(productTable(sample, nickel)).toContain(
      "Construction</th><td>Unavailable",
    );
    row.TOTAL.t = null;
    expect(introduction(sample, nickel)).toMatch(/nickel.*unavailable.*2012/i);
    expect(breakdown(row)).not.toContain("%");
  });
});

describe("annual differences", () => {
  it("summarises both persistent orderings without controls in the static plot", () => {
    const plot = historyPlot(data, copper);
    expect(plot).toContain("Construction was higher in all");
    expect(plot).not.toContain("<input");
    expect(historyPlot(data, iron)).toContain(
      "three groups were higher in all",
    );
  });

  it("retains the direction and exact magnitude of a small nickel difference", () => {
    expect(comparisonNote(data, nickel)).toContain("uncertainty");
    expect(finding(data, nickel)).toContain("8,063 tonnes more");
    expect(zoomPanel(data, nickel)).toContain("0 to 5 Mt");
    const plot = historyPlot(data, nickel, true);
    expect(plot).toMatch(/higher in 4 years.*three groups in 11/);
    expect(plot.match(/ checked/g)).toHaveLength(1);
    expect(plot).toMatch(
      /value="2012" aria-label="2012 · Three groups higher by 8,063 t" checked><i class="below tiny"/,
    );
    expect(productTable(data, nickel)).toContain(
      "2012</th><td>Three groups higher by 8,063 t",
    );
  });

  it("distinguishes a tie from a missing year in both accessible labels and marks", () => {
    const sample = structuredClone(data);
    product(sample, nickel).gap.t = 0;
    product(sample, { ...nickel, year: 2013 }).gap.t = null;
    expect(finding(sample, nickel)).toContain("equal");
    const plot = historyPlot(sample, nickel, true);
    expect(plot).toMatch(/2012 · Equal.*class="tie"/);
    expect(plot).toMatch(/2013 · Unavailable.*class="missing"/);
  });
});

describe("country comparisons", () => {
  const bg = state("view=countries&country=BG&year=2010");
  it("identifies the national scope and keeps each flag with its observation", () => {
    expect(headline(bg)).toContain("domestic");
    expect(introduction(data, bg)).toContain("all metal ores");
    expect(countryFocus(data, bg)).toMatch(
      /28,007,898 tonnes \(estimated\).*10,031,884 tonnes \(imputed\).*35\.82%/,
    );
    const table = countryTable(data, bg);
    expect(table).toContain('class="selected"><th scope="row">Bulgaria');
    expect(table).toMatch(/28,007,898 \(estimated\).*10,031,884 \(imputed\)/);
    expect(countryFocus(data, state("view=countries&year=2024"))).toContain(
      "588.1 times",
    );
  });

  it("suppresses the ratio for zero extraction or absent data, without drawing a missing bar", () => {
    const sample = structuredClone(data);
    const row = sample.countries[2010].BG;
    row.DE = { t: 0, flags: "ei" };
    expect(countryFocus(sample, bg)).toContain("0 tonnes (estimated, imputed)");
    expect(countryFocus(sample, bg)).not.toContain("ratio");
    row.DE.t = null;
    expect(countryTable(sample, bg)).toContain(
      'Unavailable<div class="national-track" aria-hidden="true"></div>',
    );
    expect(countryFocus(sample, bg)).not.toContain("ratio");
  });
});
