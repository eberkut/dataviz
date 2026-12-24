import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import manifest from "../../../../tests/fixtures/weather/manifest.json";
import {
  clock,
  comparison,
  dates,
  dayKey,
  dayOutcome,
  departures,
  startRanges,
  readState,
  study,
  writeState,
} from "./model";

const sites = manifest.sites.map((s) => s.id);
const parse = (query = "") => readState(new URLSearchParams(query), sites);
function grid(id: string) {
  const { file } = manifest.sites.find((s) => s.id === id)!;
  return gunzipSync(
    readFileSync(
      new URL("../../../../tests/fixtures/weather/" + file, import.meta.url),
    ),
  );
}
const lanveoc = grid("29120001");

describe("departure settings", () => {
  it("round trips a dated station and selected day", () => {
    const state = parse(
      "station=29075001-2016&comparer=29120001&date=01-15&jours=1&jour=2008-01-15&retard=1&duree=60&depart=09-06&flex=30",
    );
    expect(state).toEqual({
      station: "29075001-2016",
      compare: "29120001",
      date: "01-15",
      days: 1,
      selected: "2008-01-15",
      later: true,
      departure: 546,
      duration: 60,
      flex: 30,
    });
    expect(readState(writeState(state), sites)).toEqual(state);
    expect(clock(546)).toEqual("09 h 06");
  });
  it("ignores invalid dates, unknown stations and repeated sites", () => {
    const initial = parse();
    expect(
      parse(
        "station=29075001&comparer=29120001&date=02-31&jour=2008-01-17&duree=90&depart=12-60&flex=-1",
      ),
    ).toEqual(initial);
    expect(parse("date=13-10&jour=2010-01-14").selected).toEqual("2010-01-14");
    expect(parse("date=2-1")).toEqual(initial);
    expect(readState(writeState(initial), sites)).toEqual(initial);
    expect(() => readState(new URLSearchParams(), [])).toThrow("No stations");
  });
  it("rounds to the grid and keeps the entire walk between 09:00 and 18:00", () => {
    expect(parse("depart=10-04").departure).toBe(606);
    expect(parse("depart=00-00").departure).toBe(540);
    expect(parse("depart=15-00&duree=360").departure).toBe(720);
    const any = parse("flex=any&retard=1");
    expect(any.later).toBe(false);
    expect(readState(writeState(any), sites)).toEqual(any);
  });
  it("counts only actual local dates and stops at the edition boundary", () => {
    expect(dates(parse("date=02-29&jours=1"))).toEqual([
      "2008-02-29",
      "2012-02-29",
      "2016-02-29",
      "2020-02-29",
      "2024-02-29",
    ]);
    const end = dates(parse("date=12-31"));
    expect(end).toHaveLength(134);
    expect(end[1]).toBe("2007-01-01");
    expect(end.at(-1)).toBe("2025-12-31");
  });
});

describe("dry windows", () => {
  it("distinguishes a later departure, moving either way and unrestricted hindsight", () => {
    const result = study(lanveoc, parse());
    expect(result.coverage).toEqual({
      total: 140,
      complete: 140,
      years: 20,
      eligible: true,
    });
    expect(result.provisional).toBe(12580);
    expect(result.strict).toMatchObject({ complete: 0, eligible: false });
    expect(result.counts).toEqual({
      fixed: 90,
      flex: 103,
      either: 103,
      later: 97,
      any: 121,
    });
    expect(result.curve).toHaveLength(61);
    expect(result.peak).toEqual({ start: 744, count: 95 });
    expect(result.curve[10]).toBe(90);
    expect(result.best).toEqual({
      start: 564,
      count: 92,
      recovered: 4,
      lost: 2,
      ties: 2,
      from: 540,
      until: 660,
    });
    expect(result.rows.find((row) => row.date === "2008-01-15")).toMatchObject({
      starts: [540, 546, 552, 558, 564, 570],
      flex: 570,
      later: null,
    });
    expect(result.rows.find((row) => row.date === "2023-01-16")).toMatchObject({
      starts: [666],
      flex: null,
      any: 666,
    });
    expect(study(lanveoc, parse("retard=1")).counts.flex).toBe(97);
    expect(study(lanveoc, parse("flex=any")).counts.flex).toBe(121);
  });
  it("requires the whole day, even for a shorter walk, and prefers the earlier tied start", () => {
    const slots = new Uint8Array(7305 * 90).fill(1);
    // A 10:00–11:00 walk spans slots 10 to 19. Nearest alternatives are 09:24 and 10:36.
    slots[14] = 2;
    slots[15] = 4;
    slots[179] = 0;
    slots[180] = 5;
    const report = study(slots, parse("date=01-01&duree=60"));
    expect(report.best.start).toBe(564);
    expect(study(slots, parse("date=01-01&duree=60&retard=1")).best.start).toBe(
      636,
    );
    expect(study(slots, parse("date=01-01&duree=60&flex=0")).best.start).toBe(
      600,
    );
    expect(report.rows[0]).toMatchObject({
      fixed: false,
      flex: 564,
      later: 636,
      any: 564,
    });
    expect(report.rows[1]).toMatchObject({
      complete: false,
      starts: [],
      any: null,
    });
    expect(report.rows[2].complete).toBe(false);
    expect(report.strict.complete).toBe(137);
    expect(report.curve).toHaveLength(81);
    expect(report.curve.at(-1)).toBe(138);
    expect(() => study(slots.subarray(1), parse())).toThrow("grid length");
  });
  it("includes the reading exactly at the end but not one at the start", () => {
    const slots = new Uint8Array(7305 * 90).fill(1);
    slots[9] = 2;
    slots[90 + 39] = 2;
    const { rows } = study(slots, parse("date=01-01&flex=0"));
    expect(rows[0].fixed).toBe(true);
    expect(rows[1]).toMatchObject({ fixed: false, flex: null, any: 594 });
  });
  it("requires ten years as well as four fifths of the requested dates", () => {
    const slots = new Uint8Array(7305 * 90).fill(1);
    expect(study(slots, parse("date=02-29&jours=1")).coverage).toEqual({
      total: 5,
      complete: 5,
      years: 5,
      eligible: false,
    });
    slots.fill(0, 0, 1461 * 90);
    expect(study(slots, parse()).coverage).toMatchObject({
      complete: 112,
      eligible: true,
    });
    slots[1470 * 90] = 0;
    expect(study(slots, parse()).coverage).toMatchObject({
      complete: 111,
      eligible: false,
    });
  });
});

describe("common dates", () => {
  const a = study(lanveoc, parse());
  const b = study(grid("29163003"), parse());
  const c = study(grid("22016001"), parse());
  it("recounts on the intersection and withholds an unsupported comparison", () => {
    const shared = comparison(a, b);
    expect(shared.coverage).toMatchObject({ complete: 132, eligible: true });
    expect(shared.a).toMatchObject({ fixed: 85, flex: 98, any: 114 });
    expect(shared.b).toEqual(b.counts);
    expect(b.coverage.eligible && c.coverage.eligible).toBe(true);
    expect(comparison(b, c).coverage).toMatchObject({
      complete: 111,
      eligible: false,
    });
  });
  it("counts a common date once even if the two walks need different hours", () => {
    const morning = new Uint8Array(7305 * 90).fill(1);
    const afternoon = morning.slice();
    morning.fill(2, 30, 90);
    afternoon.fill(2, 0, 31);
    afternoon[90] = 0;
    const state = parse("date=01-01");
    const result = comparison(study(morning, state), study(afternoon, state));
    expect(result.coverage.complete).toBe(139);
    expect(result.both).toBe(139);
    expect(result.sameTime).toBe(138);
    expect(comparison(a, a).sameTime).toBe(a.counts.any);
  });
  it("separates dates unique to each station from incomplete and wet days", () => {
    const first = new Uint8Array(7305 * 90).fill(1);
    const second = first.slice();
    first.fill(2, 0, 90);
    second.fill(2, 90, 180);
    first.fill(2, 180, 270);
    second.fill(2, 180, 270);
    first[270] = 0;
    const state = parse("date=01-01");
    const result = comparison(study(first, state), study(second, state));
    expect(result.onlyA.map(([d]) => d.date)).toEqual(["2006-01-02"]);
    expect(result.onlyB.map(([d]) => d.date)).toEqual(["2006-01-01"]);
    expect(result.neither).toBe(1);
    expect(result.both).toBe(136);
    expect(result.coverage.complete).toBe(139);
  });
  it("rejects a stale second selection even when the period lengths match", () => {
    for (const query of [
      "date=01-11",
      "jours=1",
      "duree=120",
      "depart=11-00",
      "flex=120",
      "retard=1",
    ])
      expect(() => comparison(a, study(lanveoc, parse(query)))).toThrow(
        "Different",
      );
  });
});

it("clips departure windows at the start and end of the observation day", () => {
  expect(departures(parse("depart=09-06&flex=30"))).toEqual([
    "À 9 h 06",
    "De 9 h à 9 h 36",
    "De 9 h à 15 h",
  ]);
  expect(departures(parse("depart=11-54&duree=360&flex=30&retard=1"))).toEqual([
    "À 11 h 54",
    "De 11 h 54 à 12 h",
    "De 9 h à 12 h",
  ]);
  expect(departures(parse("flex=any"))[1]).toBe("De 9 h à 15 h");
});
it("groups only consecutive starts and keeps isolated departures", () => {
  expect(startRanges([])).toEqual([]);
  expect(startRanges([540, 546, 552, 564, 600, 606])).toEqual([
    { first: 540, last: 552 },
    { first: 564, last: 564 },
    { first: 600, last: 606 },
  ]);
});
it("distinguishes a choice of directions from the nearest departure", () => {
  const slots = new Uint8Array(7305 * 90).fill(1);
  // With a one-hour walk, one wet interval at 10:30 leaves starts on both sides.
  slots[14] = 2;
  const state = parse("date=01-01&duree=60");
  const view = study(slots, state);
  expect(view.rows[0].flex).toBe(630);
  expect(dayOutcome(view.rows[0], view)).toBe("either");
  const delay = study(slots, { ...state, later: true });
  expect(dayOutcome(delay.rows[0], delay)).toBe("later");
  const standard = study(lanveoc, parse());
  expect(dayKey(standard).reduce((sum, [, n]) => sum + n, 0)).toBe(140);
  expect(dayKey(standard)[1][1]).toBeGreaterThan(0);
  expect(dayKey(standard)[4][1]).toBeGreaterThan(0);
  expect(dayKey(standard)[5][1]).toBeGreaterThan(0);
  slots[0] = 0;
  expect(dayKey(study(slots, state)).at(-1)).toEqual(["gap", 1, "jour écarté"]);
});
