import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import { readState } from "./model";
import { parse } from "./schema";
import { countryFocus, countryRows, countryTable, orePair } from "./national";

const data = parse(raw);
const state = (query: string) =>
  readState(new URLSearchParams("view=countries&" + query), data);
const fr = state("country=FR&year=2024");
const bg = state("country=BG&year=2010");

describe("country comparisons", () => {
  it("keeps each source flag with its observation", () => {
    expect(countryFocus(data, bg)).toMatch(
      /28,007,898 tonnes \(estimated\).*10,031,884 tonnes \(imputed\).*35\.82%/,
    );
    const table = countryTable(data, bg);
    expect(table).toContain('class="selected"><th scope="row">Bulgaria');
    expect(table).toMatch(/28,007,898 \(estimated\).*10,031,884 \(imputed\)/);
    const selected = countryFocus(data, fr);
    expect(selected).toContain("Mined in France");
    expect(selected).toContain("Mined for France");
    expect(selected).toContain("588.1 times");
  });

  it("requires higher extraction in every year before naming a country", () => {
    const sample = structuredClone(data);
    expect(countryTable(sample, fr)).toContain(
      "In Bulgaria, Finland and Sweden, domestic extraction exceeded demand every year from 2010 to 2024.",
    );
    sample.countries[2018].BG.DE.t = null;
    sample.countries[2023].FI.RMC.t = null;
    sample.countries[2012].SE.DE.t = sample.countries[2012].SE.RMC.t;
    expect(countryTable(sample, fr)).not.toContain("every year");
  });

  it("scales the engraved areas by tonnes on a common scale", () => {
    const scales = Array.from(
      orePair(data, fr).matchAll(/scale\(([\d.]+)\)/g),
      (match) => Number(match[1]),
    );
    expect(scales).toHaveLength(2);
    expect((scales[1]! / scales[0]!) ** 2).toBeCloseTo(91_738_114 / 155_993, 8);
  });

  it("orders the EU by demand minus domestic extraction, including zero extraction", () => {
    const rows = countryRows(data, fr);
    expect(rows).toHaveLength(27);
    expect(rows.filter(({ DE }) => DE.t === 0)).toHaveLength(13);
    expect(rows[0]).toMatchObject({ code: "DE", gap: 146_737_028 });
    expect(rows.at(-1)).toMatchObject({ code: "SE", gap: -60_242_630 });
    const plot = countryTable(data, fr);
    expect(plot).toContain("24 of 27");
    expect(plot).toContain("13 recorded no extraction");
    expect(plot).toMatch(
      /Demand exceeds domestic extraction.*Germany.*France.*Domestic extraction exceeds demand.*Sweden/s,
    );
    expect(plot).toMatch(
      /data-country="FR" aria-pressed="true".*data-country="IT".*data-country="SE"/s,
    );
    expect(plot).toContain("+146.7");
    expect(plot).toContain("−60.2");
    const nl = countryFocus(data, state("country=NL&year=2024"));
    expect(nl).toContain("Mined in the Netherlands");
    expect(nl).toContain("0 tonnes");
    expect(nl).toContain(">0 t</text>");
    expect(nl).not.toContain("ore-ratio");
  });

  it("distinguishes missing data, zeroes, near ties and exact ties", () => {
    const sample = structuredClone(data);
    const row = sample.countries[2010].BG;
    row.DE = { t: 0, flags: "ei" };
    expect(countryFocus(sample, bg)).toContain("0 tonnes (estimated, imputed)");
    expect(countryFocus(sample, bg)).not.toContain("ore-ratio");
    expect(countryTable(sample, bg)).toContain('class="mined" style="left:0%"');
    row.DE.t = null;
    expect(countryTable(sample, bg)).toContain("Bulgaria</th><td>Unavailable");
    expect(countryFocus(sample, bg)).toContain(">No data</text>");
    expect(countryFocus(sample, bg)).not.toContain("ore-ratio");
    expect(countryTable(sample, bg).match(/class="mined"/g)).toHaveLength(26);
    row.DE.t = row.RMC.t! - 3_892;
    expect(countryTable(sample, bg)).toContain("gap 3,892");
    expect(countryTable(sample, bg)).toContain("+0.004");
    row.DE.t = row.RMC.t;
    expect(countryTable(sample, bg)).toContain("Equal amounts");
    row.RMC.t = null;
    expect(countryTable(sample, bg).match(/class="footprint"/g)).toHaveLength(
      26,
    );
    for (const pair of Object.values(sample.countries[2010]))
      pair.DE.t = pair.RMC.t;
    expect(countryTable(sample, bg)).not.toContain("Of these");
    for (const pair of Object.values(sample.countries[2010])) pair.RMC.t = null;
    const plot = countryTable(sample, bg);
    expect(plot).toContain("No country has both figures");
    expect(plot).not.toMatch(/NaN|Infinity|0 of 0/);
  });
});
