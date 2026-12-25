import { describe, expect, it } from "vitest";
import fixture from "../../../../tests/fixtures/prices.json";
import { snapshot } from "./schema";
import {
  calendar,
  calendarMarks,
  calendarPaths,
  labelPosition,
} from "./calendar";
import { seriesCalendar } from "./model";

const data = snapshot.parse(fixture);
describe("calendar", () => {
  it("draws only comparable weeks, keeping equal prices with cheaper ones", () => {
    const series = data.series[0]!;
    const sample = {
      ...data,
      weeks: data.weeks.slice(0, 4),
      series: [
        {
          ...series,
          values: [
            [100, 100],
            [100, null],
            [90, 100],
            [120, 100],
          ],
        },
      ],
    } satisfies typeof data;
    const paths = calendarPaths(sample);
    const { rows } = seriesCalendar(sample, series.key);
    expect(calendarMarks(rows, paths)).toEqual({
      lower: paths.get(sample.weeks[0]!)! + paths.get(sample.weeks[2]!)!,
      higher: paths.get(sample.weeks[3]!),
    });
  });
  it("places January clockwise from noon and opposite July", () => {
    const january = labelPosition(0);
    const july = labelPosition(6);
    expect(january.x).toBeGreaterThan(0);
    expect(january.y).toBeLessThan(0);
    expect(january.x).toBeCloseTo(-july.x);
    expect(january.y).toBeCloseTo(-july.y);
    for (let month = 0; month < 12; month++) {
      const { x, y } = labelPosition(month);
      expect(Math.hypot(x, y)).toBeCloseTo(210);
    }
  });
  it("places every Thursday once, including pending week 53", () => {
    const cells = calendar(data);
    expect(cells.map((w) => w.date)).toEqual([
      ...data.weeks,
      "2026-12-24",
      "2026-12-31",
    ]);
    expect(
      cells.every((w) => w.path.startsWith("M") && !w.path.includes("NaN")),
    ).toBe(true);
    expect(new Set(cells.map((w) => w.path)).size).toBe(cells.length);
  });
  it("adds a ring only when the first Thursday of the new year arrives", () => {
    const weeks = [...data.weeks];
    const old = calendar(data);
    for (const date of ["2026-12-24", "2026-12-31"]) {
      weeks.push(date);
      expect(calendar({ ...data, weeks })).toEqual(old);
    }
    weeks.push("2027-01-07");
    const cells = calendar({ ...data, weeks });
    expect(cells.slice(0, weeks.length).map((w) => w.date)).toEqual(weeks);
    expect(cells.at(-1)).toMatchObject({ date: "2027-12-30", month: 12 });
    expect(new Set(cells.map((w) => w.path)).size).toBe(365);
  });
});
