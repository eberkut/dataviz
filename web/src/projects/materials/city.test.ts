import { expect, it } from "vitest";
import { city } from "./city";

function shafts(svg: string) {
  return Array.from(
    svg.matchAll(
      /<g transform="translate\((\d+) (\d+)\)">\s*<rect data-pit="(\w+)" width="(\d+)" height="([\d.]+)"/g,
    ),
    ([, x, y, name, width, height]) => ({
      x: +x,
      y: +y,
      name,
      width: +width,
      depth: +height,
    }),
  );
}

it("aligns the street and both shafts and reverses the longer one at a fixed scale", () => {
  const max = 70_000_000;
  const copper = shafts(city(56_975_857, 43_598_045, max, "copper"));
  const iron = shafts(city(39_191_699, 43_467_650, max, "iron"));
  for (const pair of [copper, iron]) {
    expect(pair).toMatchObject([
      { x: 60, y: 200, name: "construction", width: 380 },
      { x: 560, y: 200, name: "groups", width: 380 },
    ]);
  }
  expect(copper[0].depth).toBeGreaterThan(copper[1].depth);
  expect(iron[0].depth).toBeLessThan(iron[1].depth);
  expect(copper[1].depth / iron[1].depth).toBeCloseTo(
    43_598_045 / 43_467_650,
    8,
  );
});

it("keeps the original scale for small differences and distinguishes zero from unavailable", () => {
  const nickel = shafts(city(3_346_974, 3_281_998, 70_000_000, "nickel"));
  expect(nickel[0].depth - nickel[1].depth).toBeCloseTo(
    (240 * 64_976) / 70_000_000,
    8,
  );
  expect(shafts(city(null, 0, 70_000_000, "aluminium"))).toMatchObject([
    { name: "groups", depth: 0 },
  ]);
});
