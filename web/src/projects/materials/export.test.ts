import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import { materialsImage } from "./export";
import { readState } from "./model";
import { parse } from "./schema";

const data = parse(raw);
const digest = "0123456789abcdef".repeat(4);
const render = (query: string, sample = data) =>
  materialsImage(sample, readState(new URLSearchParams(query), sample), digest);

describe("standalone materials image", () => {
  it("retains the selected year, the full denominator and source context", () => {
    const svg = render("year=2024");
    expect(svg).toContain("Copper ore · 2024");
    expect(svg).toContain("Three manufacturing groups");
    expect(svg).toContain("Scale −13.4 to +13.4 million tonnes");
    expect(svg).toContain("56,975,857");
    expect(svg).toContain("43,598,045");
    expect(svg).toContain("13,377,812 tonnes higher");
    expect(svg).toContain("249,533,205");
    expect(svg).toContain("Other final uses · 59.7%");
    expect(svg).toContain("148,959,303");
    expect(svg).toContain("2010–" + data.latestCommonYear);
    expect(svg).toContain("Eurostat · doi:10.2908/ENV_AC_RMEFD");
    expect(svg).toContain("SHA-256 0123456789ab");
    expect(svg).not.toMatch(/Close-up|href=|<script|<foreignObject/);
  });

  it("shows copper reference depths on the iron chart", () => {
    const svg = render("metal=iron&year=2024");
    expect(svg).toContain(
      "The estimate for the three groups is 4,275,951 tonnes higher",
    );
    expect(svg).toContain(
      "Dashed lines · Copper ore in 2024 · Left 56,975,857 t · Right 43,598,045 t",
    );
  });

  it("adds a separate close-up without losing the full scale or the nickel caveat", () => {
    const svg = render("metal=nickel&year=2024&zoom=1");
    expect(svg).toContain("Depth runs from 0");
    expect(svg).toContain("Close-up");
    expect(svg).toContain("64,976 tonnes higher");
    expect(svg).toContain("no uncertainty range");
    const bauxite = render("metal=aluminium&zoom=1");
    expect(bauxite).toContain("Bauxite and other aluminium ores");
    expect(bauxite).not.toContain("no uncertainty range");
  });

  it("points to the small negative nickel gap at its exact scaled endpoint", () => {
    const svg = render("metal=nickel&year=2012");
    expect(svg).toContain("8,063 tonnes higher");
    const depth = (70 * 8063) / 1_000_000;
    expect(svg).toContain(`height="${depth}"`);
    expect(svg).toContain(`M0 ${depth}v17`);
    expect(svg).toContain(">8,063 t<");
    const sample = structuredClone(data);
    const row = sample.products[2012].MF222;
    row.gap.t = 8063;
    row.CPA_F.t! += 16126;
    row.other.t! -= 16126;
    expect(render("metal=nickel&year=2012", parse(sample))).toContain(
      `M0 ${-depth}v-17`,
    );
  });

  it("distinguishes an unavailable comparison from a tie", () => {
    const sample = structuredClone(data);
    const row = sample.products[2010].MF221;
    row.CPA_F.t = row.groups.t;
    row.gap.t = 0;
    row.other.t = row.TOTAL.t! - 2 * row.groups.t!;
    expect(render("year=2010", parse(sample))).toContain(
      "The estimates are equal",
    );
    row.CPA_F.t = row.gap.t = row.other.t = null;
    row.CPA_F.flags = row.gap.flags = row.other.flags = "ei";
    const svg = render("year=2010", parse(sample));
    expect(svg).toContain("Comparison unavailable · estimated, imputed");
    expect(svg).toContain("Shares unavailable");
    expect(svg).not.toContain('data-pit="construction"');
    expect(render("year=2010&metal=iron", sample)).not.toContain(
      "Dashed lines",
    );
  });

  it("shows the two quantities and their flags for the selected country", () => {
    const svg = render("view=countries&country=FR&year=2024");
    expect(svg).toContain("France · All metal ores · 2024");
    expect(svg).toContain("91,738,114");
    expect(svg).toContain("155,993");
    expect(svg).toContain("imputed");
    expect(svg).toContain("588.1 times its domestic extraction");
    expect(svg).toContain(
      "does not measure imports, dependence or self-sufficiency",
    );
    expect(svg).toContain("ENV_AC_RME ·");
    const bulgaria = render("view=countries&country=BG&year=2010");
    expect(bulgaria).toContain("estimated");
    expect(bulgaria).toContain("35.82% of its domestic extraction");
  });

  it("omits a multiple if domestic extraction is missing", () => {
    const sample = structuredClone(data);
    sample.countries[2010].FR.DE.t = null;
    const svg = render("view=countries&country=FR&year=2010", parse(sample));
    expect(svg).toContain("Unavailable");
    expect(svg).not.toContain("times its domestic extraction");
  });

  it("rejects untrusted markup in the snapshot digest", () => {
    expect(() =>
      materialsImage(data, readState(new URLSearchParams(), data), "<script>"),
    ).toThrow("Invalid materials digest");
  });
});
