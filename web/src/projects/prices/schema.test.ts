import { expect, it } from "vitest";
import fixture from "../../../../tests/fixtures/prices.json";
import { snapshot } from "./schema";

it("requires ordered Thursdays and aligned, unique series with both packs", () => {
  const data = snapshot.parse(fixture);
  for (const bad of [
    { weeks: [...data.weeks].reverse() },
    { weeks: ["2021-01-08", ...data.weeks.slice(1)] },
    { weeks: [data.weeks[0], ...data.weeks.slice(0, -1)] },
    { weeks: data.weeks.slice(1) },
    { series: [...data.series, data.series[0]] },
    { series: data.series.filter((row) => row.key !== "courgette-filet") },
  ])
    expect(snapshot.safeParse({ ...data, ...bad }).success).toBe(false);
});

it.each([0, -1, 125.5, "125"])("rejects %s as a price in cents", (price) => {
  const data = snapshot.parse(fixture);
  const row = data.series[0]!;
  const series = [
    { ...row, values: [[price, null], ...row.values.slice(1)] },
    ...data.series.slice(1),
  ];
  expect(snapshot.safeParse({ ...data, series }).success).toBe(false);
});
