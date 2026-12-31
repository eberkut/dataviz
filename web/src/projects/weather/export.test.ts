import fixture from "../../../../tests/fixtures/weather/manifest.json";
import { expect, it } from "vitest";
import { stationFile } from "./grid";
import { weatherImage } from "./export";
import { readState, study } from "./model";

const { sites } = fixture;
const [site, other] = sites;
const source = {
  retrieved: fixture.retrieved,
  digest: "abc123".repeat(10) + "0123",
};
const state = readState(new URLSearchParams(), [site.id]);
const grid = new Uint8Array(7305 * 90).fill(1);

it("renders an independent French document with a fixed curve, dry window and provenance", () => {
  const result = study(grid, state);
  const image = weatherImage(source, site, state, result, result.rows[0]);
  for (const text of [
    "De 9 h à 11 h",
    "De 9 h à 15 h",
    "140 / 140",
    "<polyline",
    "10 janvier 2006",
    "10 h 00 – 13 h 00",
    "Licence Ouverte 2.0",
    "Météo-France",
    "23 décembre 2026",
    "Données · abc123abc123",
  ])
    expect(image).toContain(text);
  expect(image).not.toContain("Dates communes");
  expect(image).not.toContain("Pluie pendant la balade");
  // For a 3-hour walk the entire axis spans 09:00 to 15:00, with 10:00 one sixth along.
  expect(image).toMatch(/<polyline points="120,570 [^"]* 1080,570"/);
  expect(image).toContain('<circle cx="280" cy="570"');
});

it("limits station comparisons to complete dates and escapes names as text", () => {
  const next = { ...state, days: 1 as const, later: true };
  const first = study(grid, next);
  const missing = grid.slice();
  missing[90 * 9] = 0;
  const second = study(missing, next);
  const image = weatherImage(source, site, next, first, first.rows[0], {
    site: { ...other, name: "Centre & <script>" },
    result: second,
  });
  expect(image).toContain("De 10 h à 11 h");
  expect(image).toContain("Dates communes · 19 sur 20");
  expect(image).toContain("Aucune des deux · 0 j");
  expect(image.match(/>19<\/text>/g)).toHaveLength(6);
  expect(image).toContain("Centre &amp; &lt;script&gt;");
  expect(image).not.toContain("<script>");
  expect(weatherImage(source, site, next, second, second.rows[0])).toContain(
    "Journée incomplète",
  );
});

it("distinguishes no dry spell from missing evidence", () => {
  const next = { ...state, flex: "any" as const };
  const rain = study(
    grid.map(() => 4),
    next,
  );
  const empty = study(
    grid.map(() => 0),
    next,
  );
  const image = weatherImage(source, site, next, rain, rain.rows[0], {
    site: other,
    result: empty,
  });
  expect(image).toContain("Aucun créneau sec");
  expect(image).toContain('<rect x="180" y="954" width="360" height="56"');
  expect(image).not.toContain('stroke-dasharray="12 7"');
  expect(image).toContain("Comparaison impossible");
  expect(image).not.toContain("Avec la marge");
  expect(() => weatherImage(source, site, next, empty, empty.rows[0])).toThrow(
    "Insufficient",
  );
  const fixed = { ...state, flex: 0 };
  const result = study(grid, fixed);
  expect(
    weatherImage(source, site, fixed, result, result.rows[0]).match(
      />À 10 h</g,
    ),
  ).toHaveLength(2);
});

it("reports each station’s support when the intersection falls short", () => {
  const brehat = sites.find((s) => s.id === "22016001")!;
  const a = study(
    stationFile("../tests/fixtures/weather/", brehat).grid,
    state,
  );
  const b = study(stationFile("../tests/fixtures/weather/", other).grid, state);
  const image = weatherImage(source, brehat, state, a, a.rows[0], {
    site: other,
    result: b,
  });
  expect(image).toContain("Dates communes · 111 sur 140");
  expect(image).toContain("Station 22016001 · Dates complètes · 119 sur 140");
  expect(image).toContain(
    `Station ${other.station} · Dates complètes · 132 sur 140`,
  );
  expect(image).not.toContain("Avec la marge");
});

it("distinguishes a dry walk outside the margin and marks the last partial week", () => {
  const report = study(
    stationFile("../tests/fixtures/weather/", site).grid,
    state,
  );
  const day = report.rows.find((d) => d.date === "2023-01-16")!;
  const image = weatherImage(source, site, state, report, day);
  expect(image).toContain("Pluie pendant la balade · 10 h 00 – 13 h 00");
  expect(image).toContain("Hors marge · en pointillé · 11 h 06 – 14 h 06");
  expect(image).toMatch(/<rect x="312" [^>]+stroke-dasharray=/);
  expect(image).not.toContain("fin des relevés");
  expect(image).toContain("Hors marge · 12 h 24 · 95 j");
  expect(image).toContain("en adaptant l’heure chaque jour 103 j");
  expect(image).toContain("Départs au sec · 11 h 06");
  const several = report.rows.find((d) => d.date === "2006-01-15")!;
  expect(weatherImage(source, site, state, report, several)).toContain(" ou ");
  const december = { ...state, date: "12-31" };
  const end = study(grid, december);
  expect(weatherImage(source, site, december, end, end.rows[0])).toContain(
    "fin des relevés le 31 décembre 2025",
  );
});

it("wraps separate start ranges and describes a one-day gain", () => {
  const next = { ...state, date: "01-01", days: 1 as const, duration: 60 };
  const observations = grid.slice();
  // Four isolated one-hour windows in 2006. Only the last hour works in 2007.
  observations.fill(2, 0, 90);
  for (const i of [0, 20, 40, 60]) observations.fill(1, i, i + 10);
  observations.fill(2, 365 * 90, 365 * 90 + 80);
  const report = study(observations, next);
  const image = weatherImage(source, site, next, report, report.rows[0]);
  expect(image).toContain(
    "à heure fixe au mieux 19 j · en adaptant l’heure chaque jour 19 j",
  );
  expect(image).toContain("Départs au sec · 9 h ou 11 h ou 13 h");
  expect(image).toContain('y="1159" font-size="23">15 h</text>');
});

it("keeps station codes with homonyms and uses the selected extraction date", () => {
  const result = study(grid, state);
  const name = "La Rochelle–Île de Ré";
  const image = weatherImage(
    { ...source, retrieved: "2026-12-24" },
    { ...site, name },
    state,
    result,
    result.rows[0],
    { site: { ...other, name }, result },
  );
  expect(image).toContain("24 décembre 2026");
  const panel = image.split("Dates communes")[1];
  expect(panel.split(name)).toHaveLength(3);
  for (const station of [site, other])
    expect(panel).toContain(
      `Station ${station.station} · Mesures de code 9 · 0 sur 12600`,
    );
});

it("expands the canvas for long names in the heading and both comparison rows", () => {
  const result = study(grid, state);
  const render = (name: string) =>
    weatherImage(source, { ...site, name }, state, result, result.rows[0], {
      site: { ...other, name },
      result,
    });
  const height = (svg: string) => Number(svg.match(/height="(\d+)"/)![1]);
  const name = "LA VACQUERIE-ET-SAINT-MARTIN-DE-CASTRIES (LA VACQUERIE_SAPC)";
  const image = render(name);
  expect(height(image)).toBeGreaterThan(height(render("Lanvéoc")));
  expect(image).toContain(`<title>Dehors quand même · ${name}`);
  expect(image).not.toContain(`>${name}</text>`);
  expect(image.match(/_SAPC\)<\/text>/g)).toHaveLength(3);
  // A station identifier with no word boundary still has to wrap.
  expect(height(render("X".repeat(60)))).toBeGreaterThan(
    height(render("Lanvéoc")),
  );
});

it("prints the selected exception with all departure windows, even when one site has none", () => {
  const selected = {
    ...state,
    date: "01-01",
    duration: 60,
    selected: "2006-01-02",
  };
  const a = grid.slice(),
    b = grid.slice();
  a.fill(2, 0, 180);
  b.fill(2, 90, 180);
  for (const i of [90, 110, 130, 150, 170]) a.fill(1, i, i + 10);
  a[160] = 1; // Extend the fourth window by one six-minute observation.
  const first = study(a, selected);
  const svg = weatherImage(source, site, selected, first, first.rows[1], {
    site: other,
    result: study(b, selected),
  });
  expect(svg).toContain(
    "Départs possibles le 2 janvier 2006 · tous les horaires",
  );
  expect(svg).toContain("9 h ou 11 h ou 13 h");
  expect(svg).toContain("15 h–15 h 06 ou 17 h");
  expect(svg).toContain("aucun départ au sec");
});
