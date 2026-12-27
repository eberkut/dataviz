import { describe, expect, it } from "vitest";
import catalogue from "../../../../../data/bytes/hardware.json";
import type { Data, Device } from "../types";
import {
  compare,
  encode,
  families,
  opening,
  parse,
  type Selection,
} from "./model";
import { initial, printView } from "./view";

const data: Data = {
  hardware: catalogue.devices as Device[],
  edition: "2026-10",
  places: {},
};
function read(edit: Partial<Selection> = {}) {
  const choice = { ...opening, ...edit };
  expect(parse(encode(choice), data)).toEqual(choice);
  const view = compare(choice, data);
  const page = initial(view);
  const print = printView(view);
  expect(page).toContain(view.summary);
  expect(print.notes).toContain(view.summary);
  for (const r of view.rows) {
    expect(page).toContain(r.name);
    expect(print.graphic).toContain(r.name);
  }
  return view;
}

describe("Reading everything", () => {
  it("pairs delivered GB with the share of one native device", () => {
    const { rows, summary } = read();
    expect(summary).toBe(
      "LTO-3 reads 288 GB (72%). LTO-10 PA reads 1.44 TB (3.6%).",
    );
    expect(rows).toHaveLength(11);
    expect(rows[2].result).toMatchObject({ read: 288, share: 72 });
    expect(rows[10].result).toMatchObject({ read: 1440, share: 3.6 });
    expect(read({ minutes: 1440 }).rows.at(-1)!.result?.read).toBe(34560);
    expect(read({ minutes: 1 }).title).toContain("1 min");
    expect(
      read({ minutes: 1920 }).rows.every((r) => r.result?.share === 100),
    ).toBe(true);
  });
  it("keeps undersized devices visible and caps the job at one device", () => {
    const { rows } = read({ mode: "job" });
    expect(rows.filter((r) => !r.result).map((r) => r.id)).toEqual([
      "lto1",
      "lto2",
    ]);
    expect(rows[2].result?.seconds).toBe(5000);
    expect(rows.at(-1)!.result?.seconds).toBe(1000);
    expect(read({ mode: "job", family: "ibm" }).summary).toContain("won’t fit");
    expect(initial(read({ mode: "job", gb: 1 }))).toContain("&lt;0.01%");
    const all = Object.keys(families).flatMap(
      (family) =>
        read({ family: family as Device["family"], mode: "job", gb: 100 }).rows,
    );
    expect(all).toHaveLength(19);
    for (const row of all) expect(row.result?.seconds).toBe(100000 / row.rate);
  });
  it("shows the early tie, the late plateau in speed and the IBM reversal", () => {
    const lto = read({ mode: "full" });
    expect(lto.rows.slice(0, 3).map((r) => r.fullSeconds)).toEqual([
      5000, 5000, 5000,
    ]);
    expect(lto.rows.at(-1)!.fullSeconds).toBe(100000);
    expect(lto.summary).toContain("20×");
    expect(
      read({ mode: "full", family: "ibm" }).rows.map((r) => r.fullSeconds),
    ).toEqual([7500, 7000, 6250, 6400]);
    expect(read({ mode: "full", family: "hdd" }).summary).toContain("2.72×");
    expect(read({ mode: "full", family: "ssd" }).summary).toContain("1.14×");
  });
  it("carries the film choices in their original order, including a repeated selection", () => {
    expect(parse(new URLSearchParams(), data)).toEqual(opening);
    const pair = ["lto9", "lto10la"];
    expect(
      read({ mode: "full", pair })
        .rows.filter((r) => r.selected)
        .map((r) => r.id),
    ).toEqual(pair);
    expect(read({ mode: "full", pair: ["lto9", "lto9"] }).summary).toBe(
      "LTO-9 takes 45,000 s to read in full.",
    );
  });
  it.each([
    "family=constructor",
    "mode=bad",
    "gb=3",
    "minutes=0",
    "minutes=1921",
    "minutes=3&minutes=4",
    "mode=job&gb=401",
    "mode=job&gb=1.5",
    "mode=full&first=lto9",
    "second=lto9",
    "mode=full&first=lto1&second=lto9",
    "mode=full&family=ibm&first=lto9&second=lto9",
  ])("rejects %s", (s) =>
    expect(() => parse(new URLSearchParams(s), data)).toThrow(),
  );
});
