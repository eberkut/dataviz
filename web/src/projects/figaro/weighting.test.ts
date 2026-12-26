import { expect, it } from "vitest";
import raw from "../../../../data/figaro/figaro.json";
import { parseSnapshot, select } from "./model";
import { defaults } from "./state";
import { weighting } from "./weighting";

const data = parseSnapshot(raw);

function amounts(html: string) {
  return html.match(/€[0-9]+\.[0-9]{2}/g);
}

it("reverses the home and abroad comparison for vehicles", () => {
  const html = weighting(select(data, defaults));
  expect(html).toContain("abroad with equal weights, but at home");
  expect(html).toContain("Motor vehicles · 2024");
  expect(amounts(html)).toEqual([
    "€46.93",
    "€58.28",
    "€50.14",
    "€39.56",
    "€2.93",
    "€2.17",
  ]);
  expect(html.match(/<strong>€[\d.]+/g)).toEqual([
    "<strong>€58.28",
    "<strong>€50.14",
  ]);
});

it("keeps abroad ahead for basic metals using that year's output", () => {
  const html = weighting(
    select(data, { ...defaults, industry: "C24", year: "2022" }),
  );
  expect(html).toContain("abroad under both measures");
  expect(html).toContain("Basic metals · 2022");
  expect(amounts(html)).toEqual([
    "€39.73",
    "€43.77",
    "€57.46",
    "€53.95",
    "€2.81",
    "€2.28",
  ]);
});

it("includes subsidies when averaging net product taxes", () => {
  const selection = select(data, { ...defaults, industry: "C10-12" });
  expect(selection.rows.find((row) => row.code === "LT")?.tax).toBeLessThan(0);
  const html = weighting(selection);
  expect(html).toContain("<td>€2.83</td>");
  expect(html).toContain("<td>€2.55</td>");
});
