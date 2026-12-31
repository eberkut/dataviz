export type State = {
  station: string;
  compare: string | null;
  date: string;
  days: 1 | 7;
  duration: number;
  departure: number;
  flex: number | "any";
  later: boolean;
  selected: string | null;
};

const firstYear = 2006;
const lastYear = 2025;
const first = Date.UTC(firstYear, 0, 1);
const end = Date.UTC(lastYear + 1, 0, 1);
const day = 86_400_000;
const opening = 9 * 60;
const closing = 18 * 60;
const slotsPerDay = 90;
const cadence = 6;
export const edition = firstYear + "-" + lastYear;
export const margins = [0, 30, 60, 90, 120, 180, "any"] as const;

const pad = (n: number) => String(n).padStart(2, "0");
const time = (minutes: number, separator: string) =>
  pad(Math.floor(minutes / 60)) + separator + pad(minutes % 60);
export const clock = (minutes: number) => time(minutes, " h ");

export function hour(minutes: number) {
  const rest = minutes % 60;
  return Math.floor(minutes / 60) + " h" + (rest ? " " + pad(rest) : "");
}

export const departureModes = [
  "Heure fixe",
  "Avec votre marge",
  "Tous les horaires",
];

function departureWindow({ departure, duration, flex, later }: State) {
  const last = closing - duration;
  const from =
    flex === "any"
      ? opening
      : Math.max(opening, departure - (later ? 0 : flex));
  const until = flex === "any" ? last : Math.min(last, departure + flex);
  return { from, until, last };
}

export function departures(state: State) {
  const { from, until, last } = departureWindow(state);
  const { departure } = state;
  const range = (a: number, b: number) =>
    a === b ? "À " + hour(a) : "De " + hour(a) + " à " + hour(b);
  return [
    range(departure, departure),
    range(from, until),
    range(opening, last),
  ];
}

// Never bridge a wet six-minute step between two otherwise feasible starts.
export function startRanges(starts: number[]) {
  const ranges: { first: number; last: number }[] = [];
  for (const start of starts) {
    const current = ranges.at(-1);
    if (current && current.last + cadence === start) current.last = start;
    else ranges.push({ first: start, last: start });
  }
  return ranges;
}

// Calendar arithmetic only. The station files already use local daytime slots.
export function dates(state: Pick<State, "date" | "days">): string[] {
  const [month, date] = state.date.split("-").map(Number);
  const values: string[] = [];
  for (let year = firstYear; year <= lastYear; year++) {
    const start = Date.UTC(year, month - 1, date);
    if (new Date(start).getUTCDate() !== date) continue;
    for (let i = 0; i < state.days && start + i * day < end; i++)
      values.push(new Date(start + i * day).toISOString().slice(0, 10));
  }
  return values;
}

export function readState(
  query: URLSearchParams,
  sites: readonly string[],
): State {
  if (!sites.length) throw Error("No stations");
  const station = sites.find((id) => id === query.get("station")) ?? sites[0];
  const compare =
    sites.find((id) => id === query.get("comparer") && id !== station) ?? null;
  const date = query.get("date") ?? "01-10";
  const valid =
    /^\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse("2008-" + date)) &&
    new Date("2008-" + date).toISOString().slice(5, 10) === date;
  const period: Pick<State, "date" | "days"> = {
    date: valid ? date : "01-10",
    days: query.get("jours") === "1" ? 1 : 7,
  };
  const duration =
    [60, 120, 180, 240, 300, 360].find(
      (v) => String(v) === query.get("duree"),
    ) ?? 180;
  const departure = query.get("depart") ?? "";
  const [h, m] = /^([01]\d|2[0-3])-[0-5]\d$/.test(departure)
    ? departure.split("-").map(Number)
    : [10, 0];
  const rounded = Math.round((h * 60 + m) / cadence) * cadence;
  const flex = margins.find((v) => String(v) === query.get("flex")) ?? 60;
  const selected = query.get("jour");
  return {
    station,
    compare,
    ...period,
    duration,
    departure: Math.max(opening, Math.min(rounded, closing - duration)),
    flex,
    later: flex !== "any" && query.get("retard") === "1",
    selected: selected && dates(period).includes(selected) ? selected : null,
  };
}

export function writeState(state: State): URLSearchParams {
  const query = new URLSearchParams({
    station: state.station,
    date: state.date,
    jours: String(state.days),
    duree: String(state.duration),
    depart: time(state.departure, "-"),
    flex: String(state.flex),
    edition,
  });
  if (state.later && state.flex !== "any") query.set("retard", "1");
  if (state.compare) query.set("comparer", state.compare);
  if (state.selected) query.set("jour", state.selected);
  return query;
}

export type Day = {
  date: string;
  slots: Uint8Array;
  complete: boolean;
  fixed: boolean;
  flex: number | null;
  either: number | null;
  later: number | null;
  any: number | null;
  starts: number[];
};

function outing(date: string, slots: Uint8Array, state: State): Day {
  const complete = slots.every((slot) => slot >= 1 && slot <= 4);
  const starts: number[] = [];
  const { departure, duration, flex } = state;
  let any: number | null = null;
  let later: number | null = null;
  const margin = flex === "any" ? closing - opening : flex;
  if (complete) {
    const wet = new Uint8Array(slotsPerDay + 1);
    for (let i = 0; i < slots.length; i++)
      wet[i + 1] = wet[i] + Number(slots[i] === 2 || slots[i] === 4);
    const length = duration / cadence;
    for (let i = 0; i <= slots.length - length; i++) {
      if (wet[i + length] !== wet[i]) continue;
      const start = opening + i * cadence;
      starts.push(start);
      // Earlier starts win ties because the scan moves forward.
      if (
        any === null ||
        Math.abs(start - departure) < Math.abs(any - departure)
      )
        any = start;
      if (later === null && start >= departure && start <= departure + margin)
        later = start;
    }
  }
  const either =
    any !== null && Math.abs(any - departure) <= margin ? any : null;
  return {
    date,
    slots,
    complete,
    fixed: any === departure,
    flex: state.later && flex !== "any" ? later : either,
    either,
    later,
    any,
    starts,
  };
}

export function coverage(rows: { date: string }[], total: number) {
  const years = new Set(rows.map(({ date }) => date.slice(0, 4))).size;
  return {
    total,
    complete: rows.length,
    years,
    eligible: years >= 10 && rows.length * 5 >= total * 4,
  };
}
export type Coverage = ReturnType<typeof coverage>;

function counts(rows: Day[]) {
  const count = (field: "flex" | "either" | "later" | "any") =>
    rows.filter((row) => row[field] !== null).length;
  return {
    fixed: rows.filter((row) => row.fixed).length,
    flex: count("flex"),
    either: count("either"),
    later: count("later"),
    any: count("any"),
  };
}
export type Counts = ReturnType<typeof counts>;

function quality(rows: Day[]) {
  let provisional = 0;
  const strict = rows.filter((row) => {
    const before = provisional;
    for (const slot of row.slots) if (slot >= 3) provisional++;
    return before === provisional;
  });
  return { provisional, strict };
}

export function study(grid: Uint8Array, state: State) {
  if (grid.length !== ((end - first) / day) * slotsPerDay)
    throw Error("Unexpected station grid length");
  const rows = dates(state).map((date) => {
    const index = ((Date.parse(date) - first) / day) * slotsPerDay;
    return outing(date, grid.subarray(index, index + slotsPerDay), state);
  });
  const complete = rows.filter((row) => row.complete);
  const curve = Array<number>(slotsPerDay - state.duration / cadence + 1).fill(
    0,
  );
  const { provisional, strict } = quality(complete);
  for (const row of complete) {
    for (const start of row.starts) curve[(start - opening) / cadence]++;
  }
  const { from, until } = departureWindow(state);
  const allowed = curve.slice(
    (from - opening) / cadence,
    (until - opening) / cadence + 1,
  );
  const count = Math.max(...allowed);
  const ties = allowed.flatMap((v, i) =>
    v === count ? [from + i * cadence] : [],
  );
  // Chronological order breaks ties between equally distant departures.
  const start = ties.reduce((a, b) =>
    Math.abs(a - state.departure) <= Math.abs(b - state.departure) ? a : b,
  );
  const peak = Math.max(...curve);
  const gained = complete.filter(
    (row) => !row.fixed && row.starts.includes(start),
  ).length;
  const lost = complete.filter(
    (row) => row.fixed && !row.starts.includes(start),
  ).length;
  const { duration, departure, flex, later } = state;
  return {
    duration,
    departure,
    flex,
    later,
    rows,
    counts: counts(complete),
    coverage: coverage(complete, rows.length),
    strict: coverage(strict, rows.length),
    provisional,
    curve,
    best: {
      start,
      count,
      recovered: gained,
      lost,
      ties: ties.length,
      from,
      until,
    },
    peak: {
      count: peak,
      start: count === peak ? start : opening + curve.indexOf(peak) * cadence,
    },
  };
}
export type Study = ReturnType<typeof study>;

// A nearest dry start alone cannot tell us whether both directions worked.
export function dayOutcome(row: Day, study: Study) {
  if (!row.complete) return "gap";
  if (row.fixed) return "onTime";
  if (row.flex === null) return row.any === null ? "rain" : "beyond";
  if (row.later === null) return "earlier";
  return row.starts.some(
    (start) => start >= study.best.from && start < study.departure,
  )
    ? "either"
    : "later";
}
export const arrows = { earlier: "←", later: "→", either: "↔" };

export function dayKey(study: Study) {
  const count = {
    onTime: 0,
    earlier: 0,
    later: 0,
    either: 0,
    beyond: 0,
    rain: 0,
    gap: 0,
  };
  for (const row of study.rows) count[dayOutcome(row, study)]++;
  return [
    ["onTime", count.onTime, "à " + hour(study.departure)],
    ["earlier", count.earlier, "plus tôt"],
    ["later", count.later, "plus tard"],
    ["either", count.either, "plus tôt ou plus tard"],
    ["beyond", count.beyond, "hors marge seulement"],
    ["rain", count.rain, "sans créneau sec"],
    ["gap", count.gap, count.gap === 1 ? "jour écarté" : "jours écartés"],
  ] as const;
}

export function comparison(a: Study, b: Study, selected: string | null = null) {
  if (
    a.duration !== b.duration ||
    a.departure !== b.departure ||
    a.flex !== b.flex ||
    a.later !== b.later
  )
    throw Error("Different departure rules");
  if (
    a.rows.length !== b.rows.length ||
    a.rows.some((row, i) => row.date !== b.rows[i].date)
  )
    throw Error("Different calendar dates");
  const shared = a.rows.filter((row, i) => row.complete && b.rows[i].complete);
  const other = b.rows.filter((row, i) => row.complete && a.rows[i].complete);
  let both = 0;
  let sameTime = 0;
  const different: [Day, Day][] = [];
  const onlyA: [Day, Day][] = [];
  const onlyB: [Day, Day][] = [];
  for (const [i, row] of shared.entries()) {
    const second = other[i];
    if (row.any === null || second.any === null) {
      if (row.any !== null) onlyA.push([row, second]);
      if (second.any !== null) onlyB.push([row, second]);
      continue;
    }
    both++;
    if (row.starts.some((start) => second.starts.includes(start))) sameTime++;
    else different.push([row, second]);
  }
  const cases = [...different, ...onlyA, ...onlyB];
  return {
    example: cases.find(([d]) => d.date === selected) ?? cases[0],
    both,
    sameTime,
    different,
    onlyA,
    onlyB,
    neither: shared.length - both - onlyA.length - onlyB.length,
    coverage: coverage(shared, a.rows.length),
    a: counts(shared),
    b: counts(other),
    slots: shared.length * slotsPerDay,
    provisional: [quality(shared).provisional, quality(other).provisional],
  };
}
