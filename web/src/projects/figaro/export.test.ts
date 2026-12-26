import { expect, it } from "vitest";
import raw from "../../../../data/figaro/figaro.json";
import { chart } from "./export";
import { parseSnapshot, select } from "./model";
import { defaults, parameters, type State } from "./state";

const data = parseSnapshot(raw);
const digest = "1234567890abcdef".repeat(4);
const base = "https://example.org/dataviz/the-second-label/?";
function render(options: Partial<State>) {
  const state = { ...defaults, ...options };
  return chart(select(data, state), base + parameters(state), digest);
}

it("exports the opening answer and its denominator, method, edition and link", () => {
  const svg = render({});
  for (const text of [
    "The Second Label · Motor vehicles · 2024",
    "Where is the value created?",
    "Average across 27 countries",
    "Each country counts equally",
    "per €100 of final demand",
    "€50.14",
    "€25.33",
    "€21.60",
    "€27.59",
    "€22.55",
    "Net product taxes",
    "€2.93",
    "basic prices",
    "shipments or retail prices",
    "Eurostat FIGARO · 2026 edition",
    "SHA-256 1234567890ab",
    'href="' + base + 'year=2024&amp;industry=C29"',
    "Boundary · Home country",
    "Width shows euros per €100",
    "Net product taxes can be negative",
  ])
    expect(svg).toContain(text);
  expect(svg).not.toMatch(/NaN|undefined|Infinity/);
});

it("compares both countries at the selected boundary and keeps the unrounded totals", () => {
  const svg = render({
    producer: "AT",
    pin: "ES",
    part: "home",
    cut: "withinEU",
    order: "abroad",
  });
  for (const text of [
    "Boundary · EU",
    "Home suppliers per €100 · Austria €13.76 / Spain €34.36",
    "€76.87",
    "€74.54",
    "Total at home",
    "€52.47",
    "AT · Annual output €17.65bn",
    "ES · Annual output €87.13bn",
    "€2.00",
    "€2.09",
    "Order · Suppliers abroad",
    "Home suppliers highlighted",
    "pin=ES&amp;cut=withinEU&amp;order=abroad",
  ])
    expect(svg).toContain(text);
});

it("compares a mean against a pin and flags low output in either column", () => {
  const svg = render({ pin: "MT", cut: "direct" });
  expect(svg).toContain("Average across 27 countries €25.33");
  expect(svg).toContain("Malta €");
  expect(svg).toContain("MT · Annual output €299.50m *");
  const pair = render({ producer: "CY", pin: "MT" });
  expect(pair).toContain("CY · Annual output €22.51m *");
  expect(pair).toContain("MT · Annual output €299.50m *");
  expect(pair).toContain("* Annual industry output below €5bn");
});

it("preserves signed taxes for both accounts", () => {
  const svg = render({ industry: "C10-12", producer: "LT", pin: "FI" });
  expect(svg).toContain("-€1.97");
  expect(svg).toContain("-€0.52");
});

it("shows the leading countries for all producers or the recipients of one origin", () => {
  const overview = render({ view: "connections" });
  expect(overview).toContain("Which foreign countries contribute most?");
  expect(overview).toContain("Germany · DE");
  expect(overview).toContain("20 of 27");
  const trace = render({ view: "connections", origin: "DE" });
  expect(trace).toContain("Germany · 26 foreign producers");
  expect(trace).toContain("Value added in Germany");
  expect(trace).not.toContain("Germany · DE");
});

it("shows the selected producer even while tracing a contributor", () => {
  const svg = render({
    view: "connections",
    producer: "EE",
    industry: "C26",
    origin: "CN",
  });
  for (const text of [
    "China → Estonia · €11.69",
    "Finland · FI",
    "€5.43",
    "Annual output €1.50bn · below €5bn",
    "Rankings exclude home",
    "Rest-of-world group · €8.40",
    "€19.59",
    "€7.12",
    "€34.15",
    "€36.49",
    "€2.65",
  ])
    expect(svg).toContain(text);
});

it("keeps both fifth places and escapes long links in text and attributes", () => {
  const state = {
    ...defaults,
    view: "connections" as const,
    industry: "C21",
    producer: "EL",
  };
  const url =
    base + parameters(state) + "&extra=" + "a".repeat(110) + '"><script>';
  const svg = chart(select(data, state), url, digest);
  expect(svg).toContain("France · FR");
  expect(svg).toContain("Italy · IT");
  expect(svg.match(/>€0\.70 \(tie\)/g)).toHaveLength(2);
  expect(svg).toContain("&quot;&gt;&lt;script&gt;");
  expect(svg).not.toContain("<script>");
  expect(
    svg.slice(svg.indexOf("Explore this selection")).match(/<text /g),
  ).toHaveLength(3);
});

it("discloses a magnified scale for very small foreign contributions", () => {
  const svg = render({ view: "connections", origin: "ME", industry: "C21" });
  expect(svg).toContain("widths ×1000");
  expect(svg).toContain("Producers ranked by value added in Montenegro");
  expect(svg.match(/>€0.01 \(tie\)/g)).toHaveLength(5);
});

it("keeps the pin in the Connections link without replacing the selected producer", () => {
  const svg = render({ view: "connections", producer: "AT", pin: "ES" });
  expect(svg).toContain("producer=AT&amp;pin=ES&amp;view=connections");
  expect(svg).toContain("Annual output €17.65bn");
  expect(svg).not.toContain("Annual output €87.13bn");
  expect(svg).not.toContain("below €5bn");
});

it("distinguishes magnified sub-cent amounts from zero and names the ranked producer", () => {
  const svg = render({ view: "connections", origin: "ME", producer: "DE" });
  expect(svg).toContain("Montenegro → Germany · &lt;€0.01");
  expect(svg).toContain("Top contributors to Germany");
  expect(svg).toContain("Germany · Montenegro contributes less than €0.01");
});
