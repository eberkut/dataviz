import { expect, it } from "vitest";
import raw from "../../../../data/figaro/figaro.json";
import { graphic, fold } from "./charts";
import { parseSnapshot, select } from "./model";
import { defaults, parts, type State } from "./state";

const data = parseSnapshot(raw);
const draw = (state: Partial<State> = {}) =>
  graphic(select(data, { ...defaults, ...state }));
const network = (state: Partial<State> = {}) =>
  draw({ view: "connections", ...state });

it("keeps country positions fixed when the ledger changes order", () => {
  const sorted = { sort: "tax", desc: true } as const;
  expect(draw(sorted)).toBe(draw());
  expect(network(sorted)).toBe(network());
});

it("moves the same ordered strips across the seam through both changes of leader", () => {
  const panel = (cut: State["cut"]) => fold(select(data, { ...defaults, cut }));
  const order = panel("domestic").map(({ row }) => row.code);
  expect(order[0]).toBe("DE");
  for (const [cut, at, es] of [
    ["direct", 23.17, 18.12],
    ["domestic", 36.93, 52.47],
    ["withinEU", 76.87, 74.54],
  ] as const) {
    const strips = panel(cut);
    expect(strips.map(({ row }) => row.code)).toEqual(order);
    expect(strips[order.indexOf("AT")].inside).toBeCloseTo(at);
    expect(strips[order.indexOf("ES")].inside).toBeCloseTo(es);
    for (const { start, inside } of strips)
      expect(start + (inside * 100) / 206).toBeCloseTo(50, 10);
  }
});

it("orders by the full foreign amount or by country and resolves ties by code", () => {
  const s = select(data, { ...defaults, order: "abroad" });
  const amounts = fold(s).map(({ row }) => row.eu + row.away);
  expect(amounts).toEqual(amounts.toSorted((a, b) => b - a));
  s.state.order = "country";
  expect(fold(s)[0].row.code).toBe("AT");
  s.state.order = "eu";
  s.rows[0].eu = s.rows[1].eu = 100;
  expect(
    fold(s)
      .slice(0, 2)
      .map(({ row }) => row.code),
  ).toEqual(["AT", "BE"]);
});

it("exports full widths even for negative net taxes and marks both compared accounts", () => {
  const s = select(data, {
    ...defaults,
    industry: "C10-12",
    year: "2022",
    producer: "AT",
    pin: "ES",
    part: "home",
  });
  expect(s.rows.some((row) => row.tax < 0)).toBe(true);
  const svg = graphic(s);
  const widths = Array.from(
    svg.matchAll(/<rect [^>]*width="([\d.]+)" height="15"/g),
    (match) => Number(match[1]),
  );
  expect(widths).toHaveLength(108);
  const values = fold(s).flatMap(({ row }) => parts.map((key) => row[key]));
  values.forEach((value, i) => expect(widths[i]).toBeCloseTo(2.2 * value, 8));
  expect(svg.match(/font-weight="bold"/g)).toHaveLength(2);
  expect(svg.match(/opacity="0.23"/g)).toHaveLength(81);
  expect(svg).toContain("← All domestic firms");
  expect(draw({ part: "away", cut: "withinEU" })).toContain(">€21.13</text>");
  expect(svg).toMatch(/>\w+ \*<\/text>/);
  expect(draw({ pin: "ES", cut: "withinEU" })).toContain(">€74.54</text>");
});

it("connects 27 producers to the largest named foreign contributors", () => {
  const svg = network();
  expect(svg.match(/class="silk"/g)).toHaveLength(27);
  expect(svg.match(/Germany contributes/g)).toHaveLength(20);
  expect(svg.match(/China contributes/g)).toHaveLength(3);
  expect(svg).not.toMatch(/WRL_REST|Rest of the world|NaN|Infinity/);
});

it("keeps ties at both cutoffs", () => {
  const s = select(data, { ...defaults, view: "connections", producer: "EE" });
  s.producer!.foreign[5].rank = 5;
  s.producer!.foreign[5].tied = true;
  s.rows[0].foreign[1].rank = 1;
  const svg = graphic(s);
  expect(svg.match(/Estonia · [^<]+ contributes/g)).toHaveLength(6);
  expect(svg.match(/Austria · [^<]+ contributes/g)).toHaveLength(2);
  expect(svg).toContain("(tie)");
});

it("preserves the Estonia to China link and its exact width while tracing a contributor", () => {
  const state = { industry: "C26", producer: "EE" };
  const detail = network(state);
  const trace = network({ ...state, origin: "CN" });
  const amount = data.accounts["2024"].C26.EE.va.CN;
  expect(detail.match(/Estonia · [^<]+ contributes/g)).toHaveLength(5);
  expect(detail).toContain("Estonia · Finland contributes €5.43");
  for (const svg of [detail, trace]) {
    expect(svg).toContain("Estonia · China contributes €11.69");
    expect(svg).toContain(`stroke-width="${amount * 1.35}"`);
  }
  expect(trace.match(/China contributes/g)).toHaveLength(27);
  const eu = network({ origin: "DE" });
  expect(eu.match(/Germany contributes/g)).toHaveLength(26);
  expect(eu).not.toContain("Germany · Germany contributes");
});

it("ranks a traced origin across producers, independently of their supplier rankings", () => {
  const svg = network({ origin: "BR" });
  expect(svg).toContain("Portugal · Brazil contributes €0.56</title>");
  for (const code of ["Spain", "Poland"])
    expect(svg).toContain(code + " · Brazil contributes €0.41 (tie)");
});
