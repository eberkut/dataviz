import { expect, it } from "vitest";
import raw from "../../../../data/ports/ports.json";
import { quay, tide } from "./charts";
import { chart } from "./export";
import { createModel, crossover, parseSnapshot } from "./model";

const { select } = createModel(parseSnapshot(raw));
const digest = "1234567890abcdef".repeat(4);
const page = "https://eberkut.github.io/dataviz/running-empty/";
const url = `${page}?year=2025&edition=2017-2025&sha256=${digest}`;

it("distinguishes a reported zero from a tiny positive and flags both disputed years", () => {
  const state = { port: "IT_0ITRAN", peer: "IT_0ITSVN" };
  const snapshot = chart(select({ ...state, year: 2020 }), page, digest)!;
  expect(snapshot).toContain("0.00% · 0 of 190,690 TEU empty");
  expect(snapshot).toContain("&lt;0.01% · 8 of 186,726 TEU empty");
  expect(snapshot).toContain("44,957 of 194,868");
  expect(chart(select({ ...state, year: 2021 }), page, digest)).toContain(
    "50,374 of 212,926",
  );
  expect(chart(select(state), page, digest)).not.toContain("unresolved");
});

it("keeps every overall tick in place when the direction bands appear", () => {
  const combined = quay(select({ split: false }));
  const split = quay(select());
  const ticks = (svg: string) =>
    svg.match(/<path d="M[\d.]+ [^"]+h[^"]+" stroke="#10374a"/g);
  expect(ticks(combined)).toHaveLength(71);
  expect(ticks(split)).toEqual(ticks(combined));
  expect(combined).not.toContain('fill="url(#outbound)"');
  expect(split).toContain('fill="url(#outbound)"');
  expect(split).toContain('fill="#137375"');
});

it("labels the suggested contrast until the reader selects a port", () => {
  const sample = select();
  const opening = quay(sample, 1100);
  expect(opening).toContain(">Alicante · ES</text>");
  expect(opening).toContain(">Caniçal · PT</text>");
  const pair = quay({ ...sample, rows: sample.example! }, 360);
  expect(pair).toContain('text-anchor="start" font-weight="bold">Alicante');
  expect(pair).toContain('text-anchor="end" font-weight="bold">Caniçal');
  expect(quay(select({ port: "ES_2ESALC" }), 1100)).not.toContain(
    ">Alicante · ES</text>",
  );
});

it("assigns each port its share of total handling across the whole quay", () => {
  const s = select({ scope: "all", weight: "pooled", floor: 0 });
  const svg = quay(s, 360);
  const widths = Array.from(
    svg.matchAll(/<path d="M[\d.]+ [^"]+h([^"]+)" stroke="#10374a"/g),
    (m) => Number(m[1]),
  );
  expect(svg).toContain("Langeoog · DE / Esens · DE");
  expect(quay(s, 220)).not.toContain(">Langeoog · DE / Esens · DE</text>");
  expect(widths).toHaveLength(181);
  const total = widths.reduce((sum, w) => sum + w, 0);
  for (const [i, row] of s.rows.entries()) {
    expect(widths[i]).toBeGreaterThan(0);
    expect(widths[i] / total).toBeCloseTo(row.total / s.summary!.total, 6);
  }
});

it("shows the two pin labels and their own denominators in the standalone image", () => {
  const svg = chart(select({ port: "ES_2ESALC" }), url, digest)!;
  expect(svg).toMatch(
    /▼ Alicante · ES.*62,996 of 96,276.*18,780 of 97,144.*▲ Caniçal · PT.*58,800 of 74,685/s,
  );
  expect(svg).toContain("Eurostat");
  expect(svg).toContain("SHA-256 1234567890ab");
  expect(svg).toContain(
    `<desc>${page}?year=2025&amp;edition=2017-2025&amp;sha256=${digest}</desc>`,
  );
  expect(svg).not.toMatch(/<script|<foreignObject|href=|NaN|Infinity/);
});

it("preserves the panel and scale across focus, weighting and viewport changes", () => {
  const pooled = select({ history: true, weight: "pooled", port: "ES_2ESALC" });
  const svg = chart(pooled, url, digest)!;
  expect(svg).toMatch(/58 ports every year.*16\.73%.*24\.28%/s);
  expect(svg).not.toContain("Alicante");
  const grid = (value: string) => value.match(/>\d+%<\/text>/g);
  const phone = tide(select({ history: true, year: 2017 }), 340);
  expect(phone).toContain("’17");
  expect(phone.match(/data-year=/g)).toHaveLength(9);
  expect(grid(phone)).toEqual(grid(tide(pooled)));
  expect(grid(phone)).toEqual(grid(svg));
});

it("labels the selected sample, size and weighting without relying on the controls", () => {
  const spain = chart(select({ country: "ES", weight: "pooled" }), url, digest);
  expect(spain).toMatch(
    /Spain.*100,000 TEU.*Width shows total traffic.*24\.00%.*25\.08%/s,
  );
  expect(spain).toMatch(/24\.00%.*25\.08%.*40\.30%.*22\.86%/s);
  const all = chart(
    select({ scope: "all", floor: 0, split: false }),
    url,
    digest,
  );
  expect(all).toContain("All reporting countries · All port sizes");
  expect(all).not.toContain("higher on departure");
});

it("omits graphics when there is no comparable sample", () => {
  const annual = select({ country: "CY", floor: 1_000_000 });
  const panel = select({ country: "BE", history: true });
  expect(quay(annual)).toBe("");
  expect(tide(panel)).toBe("");
  expect(chart(panel, url, digest)).toBeUndefined();
});

it("marks only a sustained change from higher arrival to higher departure shares", () => {
  const pooled = select({ history: true, weight: "pooled", year: 2022 });
  expect(crossover(pooled)).toBe(2022);
  expect(crossover(select({ history: true }))).toBe(2024);
  expect(chart(pooled, url, digest)).toContain(
    "◆ Departures pull ahead in 2022",
  );
  const alternate = select({ history: true, country: "IE" });
  expect(crossover(alternate)).toBeUndefined();
  expect(chart(alternate, url, digest)).not.toContain("◆");
  expect(crossover(select({ history: true, country: "BE" }))).toBeUndefined();
});
