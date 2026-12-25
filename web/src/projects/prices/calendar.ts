import { arc } from "d3";
import type { Row } from "./model";
import type { Data } from "./schema";
const turn = Math.PI * 2;
export function calendar(data: Data) {
  const first = Number(data.weeks[0]!.slice(0, 4)),
    last = Number(data.weeks.at(-1)!.slice(0, 4));
  const width = 100 / (last - first + 1);
  const cells = [];
  for (let year = first; year <= last; year++) {
    const r = 88 + (year - first) * width;
    const path = arc()
      .innerRadius(r)
      .outerRadius(r + width - 1.6)
      .cornerRadius(1.7);
    for (let month = 1; month <= 12; month++) {
      const days = [];
      for (let day = 1; day <= 31; day++) {
        const d = new Date(Date.UTC(year, month - 1, day));
        if (d.getUTCMonth() === month - 1 && d.getUTCDay() === 4)
          days.push(d.toISOString().slice(0, 10));
      }
      for (const [i, date] of days.entries()) {
        const startAngle =
          ((month - 1 + i / days.length) * turn) / 12 +
          (i === 0 ? 0.014 : 0.005);
        const endAngle =
          ((month - 1 + (i + 1) / days.length) * turn) / 12 -
          (i === days.length - 1 ? 0.014 : 0.005);
        cells.push({
          date,
          month,
          path: path({
            innerRadius: r,
            outerRadius: r + width,
            startAngle,
            endAngle,
          })!,
        });
      }
    }
  }
  return cells;
}
export function labelPosition(i: number) {
  const theta = ((i + 0.5) * turn) / 12;
  return { x: 210 * Math.sin(theta), y: -210 * Math.cos(theta) };
}

export function calendarPaths(data: Data) {
  return new Map(calendar(data).map(({ date, path }) => [date, path]));
}

export function calendarMarks(rows: Row[], paths: ReadonlyMap<string, string>) {
  const marks = { lower: "", higher: "" };
  for (const { date, status } of rows) {
    if (status === "lower" || status === "higher")
      marks[status] += paths.get(date)!;
  }
  return marks;
}
