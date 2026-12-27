import * as z from "zod/mini";
import { opening, type State } from "./state";

const count = z.int().check(z.minimum(0), z.maximum(1_000_000_000));
const tuple = z
  .tuple([count, count, count, count])
  .check(z.refine(([a, i, d, o]) => i <= a && o <= d));
const annual = z.array(tuple).check(
  z.length(4),
  z.refine(
    (rows) => rows.some((row) => row[0] > 0) && rows.some((row) => row[2] > 0),
  ),
);
const port = z.strictObject({
  code: z.string().check(z.regex(/^[A-Z]{2}_[0-9][A-Z]{2}[A-Z0-9]{3}$/)),
  name: z.string().check(z.minLength(1), z.maxLength(150)),
  years: z
    .record(z.string().check(z.regex(/^\d{4}$/)), annual)
    .check(z.refine((rows) => Object.keys(rows).length > 0)),
});
const dataset = z.strictObject({
  edition: z.string().check(z.regex(/^2017-\d{4}$/)),
  ports: z.array(port).check(z.minLength(1)),
});
export type Counts = z.infer<typeof tuple>;
export type Port = z.infer<typeof port>;
export type Data = z.infer<typeof dataset>;

export function parseSnapshot(raw: unknown) {
  const data = dataset.parse(raw);
  if (!data.ports.every((p, i) => !i || p.code > data.ports[i - 1].code))
    throw Error("Duplicate or unordered port codes");
  const years = [
    ...new Set(data.ports.flatMap((p) => Object.keys(p.years))),
  ].sort();
  if (
    years.at(-1) !== data.edition.slice(-4) ||
    years.some((year, index) => Number(year) !== 2017 + index)
  )
    throw Error("Invalid port calendar");
  return data;
}

export interface Rates {
  overall: number;
  arriving: number;
  departing: number;
}
export interface Summary extends Rates {
  counts: Counts;
  total: number;
  gap: number;
}
export interface Row extends Port, Summary {
  discrepancy?: string;
  country: string;
}
interface Comparison {
  summary: Summary | null;
  alternative: Summary | null;
}
export interface Selection extends Comparison {
  state: State;
  rows: Row[];
  example: [Row, Row] | null;
  port: Row | null;
  peer: Row | null;
  history: (Comparison & { year: number })[];
  panelSize: number;
  historyLow: number;
  historyPeak: number;
}

const eu = new Set(
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(
    " ",
  ),
);
const regions = new Intl.DisplayNames("en", { type: "region" });
export const countryName = (country: string) => regions.of(country)!;

function countryCode(code: string) {
  const prefix = code.slice(0, 2);
  return prefix === "EL" ? "GR" : prefix === "UK" ? "GB" : prefix;
}

export function quarter([a, i, d, o]: Counts) {
  return {
    overall: a + d ? (100 * (i + o)) / (a + d) : null,
    arriving: a ? (100 * i) / a : null,
    departing: d ? (100 * o) / d : null,
  };
}

function totals(values: Counts[]): Counts {
  return values.reduce<Counts>(
    ([a, i, d, o], [b, j, e, p]) => [a + b, i + j, d + e, o + p],
    [0, 0, 0, 0],
  );
}

// Annual totals have positive denominators by construction. Subtract the
// fractions before division so 7/15 versus 4/15 meets the 20-point cutoff.
function pooled(counts: Counts): Summary {
  const [a, i, d, o] = counts;
  return {
    counts,
    total: a + d,
    overall: (100 * (i + o)) / (a + d),
    arriving: (100 * i) / a,
    departing: (100 * o) / d,
    gap: (100 * (i * d - o * a)) / (a * d),
  };
}

function summaries(rows: Row[], weight: State["weight"]): Comparison {
  if (!rows.length) return { summary: null, alternative: null };
  const counts = totals(rows.map((row) => row.counts));
  const mean = (key: keyof Rates) =>
    rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
  const arriving = mean("arriving");
  const departing = mean("departing");
  const equal = {
    counts,
    total: counts[0] + counts[2],
    overall: mean("overall"),
    arriving,
    departing,
    gap: arriving - departing,
  };
  const traffic = pooled(counts);
  return weight === "equal"
    ? { summary: equal, alternative: traffic }
    : { summary: traffic, alternative: equal };
}

// Compare fractions before rounding. Subtracting two percentages directly can
// give different distances for equidistant ports on either side of the target.
function distance(a: Row, b: Row) {
  const difference =
    (a.counts[1] + a.counts[3]) * b.total -
    (b.counts[1] + b.counts[3]) * a.total;
  return Math.abs(difference) / (a.total * b.total);
}

function nearest(rows: Row[], port: Row) {
  let best: Row | null = null;
  let closest = Infinity;
  for (const row of rows) {
    if (row === port) continue;
    const diff = distance(port, row);
    if (diff < closest || (diff === closest && row.code < best!.code)) {
      best = row;
      closest = diff;
    }
  }
  return best;
}

// Find a revealing pair in the current selection even when the opening ports
// disappear. Prefer the largest directional contrast at equal overall distance.
export function contrast(rows: Row[]): [Row, Row] | null {
  const inbound = rows.filter((row) => !row.discrepancy && row.gap >= 20);
  const outbound = rows.filter((row) => !row.discrepancy && row.gap <= -20);
  let best: [Row, Row] | null = null;
  let closest = 0.01;
  let spread = 0;
  for (const a of inbound) {
    for (const b of outbound) {
      const diff = distance(a, b);
      const gap = a.gap - b.gap;
      if (diff < closest || (diff === closest && gap > spread)) {
        best = [a, b];
        closest = diff;
        spread = gap;
      }
    }
  }
  return best;
}

// A change of lead requires at least one earlier year and no later reversal.
export function crossover(s: Selection, weight = s.state.weight) {
  if (!s.panelSize) return;
  const key = weight === s.state.weight ? "summary" : "alternative";
  const first = s.history.findIndex((item) => item[key]!.gap < 0);
  if (first > 0 && s.history.slice(first).every((item) => item[key]!.gap < 0))
    return s.history[first].year;
}

export function createModel(data: Data) {
  const [first, last] = data.edition.split("-").map(Number);
  const years = Array.from(
    { length: last - first + 1 },
    (_, index) => first + index,
  );
  const defaults: State = { year: last, ...opening };
  // Keep the unreconciled HaminaKotka series in the download only.
  const series = data.ports
    .filter((port) => port.code !== "FI_0FI002")
    .map((port) => {
      const country = countryCode(port.code);
      const annual = years.map((year): Row | null => {
        const quarters = port.years[year];
        if (!quarters) return null;
        const discrepancy =
          port.code === "IT_0ITRAN" && (year === 2020 || year === 2021)
            ? `Ravenna ${year} · The port reports ${year === 2020 ? "44,957 of 194,868" : "50,374 of 212,926"} TEU empty. The difference with Eurostat is unresolved.`
            : undefined;
        return { ...port, country, discrepancy, ...pooled(totals(quarters)) };
      });
      return { country, annual };
    });
  const all = [...new Set(series.map(({ country }) => country))].sort((a, b) =>
    countryName(a).localeCompare(countryName(b), "en"),
  );
  const areas = { all, eu: all.filter((country) => eu.has(country)) };
  const countries = (scope: State["scope"]) => areas[scope];

  function select(input: Partial<State> = {}): Selection {
    const state = { ...defaults, ...input };
    if (!years.includes(state.year)) state.year = last;
    const allowed = countries(state.scope);
    if (!allowed.includes(state.country)) state.country = "";
    const rows: Row[] = [];
    const panel: Row[][] = [];
    for (const { country, annual } of series) {
      if (
        state.country ? state.country !== country : !allowed.includes(country)
      )
        continue;
      const current = annual[state.year - first];
      if (!current || current.total < state.floor) continue;
      rows.push(current);
      if (
        annual.every(
          (row): row is Row => row !== null && row.total >= state.floor,
        )
      )
        panel.push(annual);
    }
    rows.sort(
      (a, b) => a.overall - b.overall || a.code.localeCompare(b.code, "en"),
    );
    const port = rows.find((row) => row.code === state.port) ?? null;
    const pinned =
      port && rows.find((row) => row !== port && row.code === state.peer);
    if (!port) state.port = "";
    if (!pinned) state.peer = "";

    // Keep the history axis steady when readers change the weighting.
    const rates: number[] = [];
    const history = years.map((year, i) => {
      const { summary, alternative } = summaries(
        panel.map((annual) => annual[i]),
        state.weight,
      );
      if (summary && alternative)
        rates.push(
          summary.arriving,
          summary.departing,
          alternative.arriving,
          alternative.departing,
        );
      return { year, summary, alternative };
    });
    return {
      state,
      rows,
      port,
      example: contrast(rows),
      peer: pinned || (port && nearest(rows, port)),
      ...summaries(rows, state.weight),
      panelSize: panel.length,
      history,
      historyLow: rates.length ? Math.min(...rates) : 0,
      historyPeak: rates.length ? Math.max(...rates) : 0,
    };
  }
  return { defaults, years, countries, select };
}
