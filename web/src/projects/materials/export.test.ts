import { describe, expect, it } from "vitest";
import raw from "../../../../data/materials/materials.json";
import { materialsImage } from "./export";
import { countries, readState } from "./model";
import { parse } from "./schema";

const data = parse(raw);
const digest = "0123456789abcdef".repeat(4);
const render = (query: string, sample = data) =>
  materialsImage(sample, readState(new URLSearchParams(query), sample), digest);

describe("standalone materials image", () => {
  it("ranks final uses against the full published denominator", () => {
    const svg = render("year=2024");
    expect(svg).toContain("What do we mine for?");
    expect(svg).toContain("All metal ores");
    expect(render("metal=gold")).toContain("including jewellery");
    expect(svg).toContain("EU total · 669,999,795 t");
    expect(svg).toContain("Top eight final uses");
    expect(svg).not.toContain("and selected use");
    expect(svg).toMatch(
      /Construction.*124,286,046.*18\.6%.*Motor vehicles and trailers.*71,476,506/s,
    );
    expect(svg).toContain("Gross tonnes by year");
    expect(svg).toContain("2024 · 124,286,046");
    expect(svg).toContain("2010–" + data.latestCommonYear);
    expect(svg).toContain("Eurostat · doi:10.2908/ENV_AC_RMEFD");
    expect(svg).toContain(
      "Eurostat is not responsible for these calculations or their interpretation.",
    );
    expect(svg).toContain("SHA-256 0123456789ab");
    expect(svg).not.toMatch(/href=|<script|<foreignObject/);
  });

  it("keeps the same share comparison and the selected year's figures", () => {
    const svg = render("year=2017&metal=silver&category=CPA_C29");
    expect(svg).toContain("Motor vehicles and trailers · 16.1%");
    expect(svg).toContain("Furniture and other manufactured goods · 16.2%");
    expect(svg).toContain("Shares for 2017");
    expect(svg).toContain("largest other use in 2024");
  });

  it("adds a negative selection outside the top eight without drawing negative lengths", () => {
    const svg = render("metal=aluminium&category=CPA_C24&year=2024");
    expect(svg).toContain("Bauxite and other aluminium ores");
    expect(svg).toContain("Top eight final uses and selected use");
    expect(svg).toMatch(/Basic metals.*-96,956.*-0\.3%/s);
    expect(svg).toContain("2024 · -96,956");
    expect(svg).toContain("negative contribution");
    expect(svg).not.toMatch(/(?:width|height)="-|NaN|Infinity/);
  });

  it("qualifies a partial ranking even if the total is known", () => {
    const sample = structuredClone(data);
    sample.products[2010].MF21.CPA_F.t = null;
    const svg = render("year=2010&metal=iron", parse(sample));
    expect(svg).toContain("Highest reported final uses (incomplete data)");
    expect(svg).not.toContain("Top eight final uses");
  });

  it("retains flags and gaps, including an unavailable denominator", () => {
    const sample = structuredClone(data);
    const row = sample.products[2010].MF21;
    row.TOTAL.t = null;
    row.CPA_F.t = null;
    row.CPA_F.flags = "ei";
    const svg = render("year=2010&metal=iron", parse(sample));
    expect(svg).toContain("EU total · Unavailable");
    expect(svg).toContain("2010 · Unavailable · estimated, imputed");
    expect(svg).toContain(">—</text>");
    expect(svg).not.toContain("Unavailable t");
  });

  it("distinguishes a measured zero from a missing observation in a flat history", () => {
    const svg = render("year=2024&category=CPA_U");
    expect(svg).toContain("Extraterritorial organisations");
    expect(svg).toContain("2024 · 0");
    expect(svg).toContain('<circle r="4"/>');
    expect(svg).not.toMatch(/NaN|Infinity/);
  });

  it("shows all EU members and highlights the selected country’s quantities and flags", () => {
    const svg = render("view=countries&country=FR&year=2024");
    expect(svg).toContain("France · All metal ores · 2024");
    for (const name of Object.values(countries))
      expect(svg).toContain(">" + name + "</text>");
    expect(svg).toContain("Demand exceeds domestic extraction");
    expect(svg).toContain("Domestic extraction exceeds demand");
    expect(svg).toContain("91,738,114");
    expect(svg).toContain("155,993");
    expect(svg).toContain("imputed");
    expect(svg).toContain("588.1 times domestic extraction");
    expect(svg).toContain(
      "does not measure imports, dependence or self-sufficiency",
    );
    expect(svg).toContain("ENV_AC_RME ·");
    const bulgaria = render("view=countries&country=BG&year=2010");
    expect(bulgaria).toContain("estimated");
    expect(bulgaria).toContain("35.82% of domestic extraction");
  });

  it("omits a multiple if domestic extraction is zero or missing", () => {
    const netherlands = render("view=countries&country=NL&year=2024");
    expect(netherlands).toContain("Mined in the Netherlands");
    expect(netherlands).toContain(">0</text>");
    expect(netherlands).toContain("positive domestic extraction");
    const sample = structuredClone(data);
    sample.countries[2010].FR.DE.t = null;
    const svg = render("view=countries&country=FR&year=2010", parse(sample));
    expect(svg).toContain("Unavailable");
    expect(svg).not.toContain("times domestic extraction");
  });

  it("rejects untrusted markup in the snapshot digest", () => {
    expect(() =>
      materialsImage(data, readState(new URLSearchParams(), data), "<script>"),
    ).toThrow("Invalid materials digest");
  });
});
