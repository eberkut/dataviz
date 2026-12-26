import * as z from "zod/mini";
import {
  defaults,
  industries,
  origins,
  producers,
  years,
  type State,
} from "./state";

const nonnegative = z.number().check(z.minimum(0));
const account = z.strictObject({
  va: z.record(z.enum([...origins, "WRL_REST"]), nonnegative),
  direct: nonnegative,
  tax: z.number(),
  outputBn: z.number().check(z.positive()),
});
const panel = z.record(z.enum(producers), account);
type Account = z.infer<typeof account>;

export function parseSnapshot(raw: unknown, openingOnly = false) {
  const sectors = openingOnly ? [defaults.industry] : Object.keys(industries);
  const calendar = openingOnly ? [defaults.year] : years;
  const data = z
    .strictObject({
      edition: z.literal("2026"),
      accounts: z.record(z.enum(calendar), z.record(z.enum(sectors), panel)),
    })
    .parse(raw);
  for (const year of Object.values(data.accounts)) {
    for (const accounts of Object.values(year)) {
      for (const [code, { va, direct, tax }] of Object.entries(accounts)) {
        const total = Object.values(va).reduce(
          (sum, value) => sum + value,
          tax,
        );
        if (direct > va[code] || Math.abs(total - 100) > 0.000001)
          throw Error("Invalid FIGARO account for " + code);
      }
    }
  }
  return data;
}

export type Data = ReturnType<typeof parseSnapshot>;
interface Summary {
  direct: number;
  home: number;
  eu: number;
  away: number;
  domestic: number;
  withinEU: number;
  tax: number;
}
export interface Row extends Account, Summary {
  code: string;
  foreign: { code: string; amount: number; rank: number; tied: boolean }[];
}
export interface Selection {
  state: State;
  rows: Row[];
  producer: Row | null;
  mean: Summary;
}

const regions = new Intl.DisplayNames("en", { type: "region" });
export function country(code: string) {
  if (code === "WRL_REST") return "Rest of the world";
  return regions.of(code === "EL" ? "GR" : code === "UK" ? "GB" : code)!;
}

const euro = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "EUR",
});
export const money = (amount: number) => euro.format(amount);

export function rankForeign(entries: { code: string; amount: number }[]) {
  const sorted = entries
    .map(({ code, amount }) => ({ code, amount, displayed: money(amount) }))
    .sort((a, b) =>
      a.displayed === b.displayed
        ? a.code.localeCompare(b.code, "en")
        : b.amount - a.amount,
    );
  let rank = 0;
  return sorted.map(({ code, amount, displayed }, index) => {
    const same = sorted[index - 1]?.displayed === displayed;
    if (!same) rank = index + 1;
    return {
      code,
      amount,
      rank,
      tied: same || sorted[index + 1]?.displayed === displayed,
    };
  });
}

function row(code: string, account: Account): Row {
  const { direct, va } = account;
  const domestic = va[code];
  let eu = 0;
  let away = 0;
  for (const [origin, value] of Object.entries(va)) {
    if (!producers.includes(origin)) away += value;
    else if (origin !== code) eu += value;
  }
  return {
    ...account,
    code,
    home: domestic - direct,
    eu,
    away,
    domestic,
    withinEU: domestic + eu,
    foreign: rankForeign(
      origins
        .filter((origin) => origin !== code)
        .map((origin) => ({ code: origin, amount: va[origin] })),
    ),
  };
}

function compare(a: Row, b: Row, { sort, desc, origin }: State) {
  let difference: number;
  if (sort === "country")
    difference = country(a.code).localeCompare(country(b.code), "en");
  else if (sort === "origin") {
    // The origin's own account has no foreign contribution from itself.
    if (a.code === origin || b.code === origin)
      return Number(a.code === origin) - Number(b.code === origin);
    difference = a.va[origin] - b.va[origin];
  } else difference = a[sort] - b[sort];
  return (
    (desc ? -difference : difference) || a.code.localeCompare(b.code, "en")
  );
}

export function select(data: Data, state: State): Selection {
  const accounts = data.accounts[state.year]?.[state.industry];
  if (!accounts) throw Error("FIGARO accounts unavailable for this selection");
  const rows = producers.map((code) => row(code, accounts[code]));
  const mean = (key: keyof Summary) =>
    rows.reduce((sum, item) => sum + item[key], 0) / rows.length;
  const summary = {
    direct: mean("direct"),
    home: mean("home"),
    eu: mean("eu"),
    away: mean("away"),
    domestic: mean("domestic"),
    withinEU: mean("withinEU"),
    tax: mean("tax"),
  };
  return {
    state,
    mean: summary,
    rows: rows.sort((a, b) => compare(a, b, state)),
    producer: rows.find((item) => item.code === state.producer) ?? null,
  };
}

// Preserve ratios within a trace while keeping its widest link visible on a phone.
export function traceScale(rows: Row[], origin: string) {
  if (!origin) return 1;
  const largest = Math.max(
    ...rows.filter((r) => r.code !== origin).map((r) => r.va[origin]),
  );
  return largest > 0
    ? 10 ** Math.max(0, Math.ceil(Math.log10(2 / largest)))
    : 1;
}

export function trace(rows: Row[], origin: string) {
  return rankForeign(
    rows
      .filter((r) => r.code !== origin)
      .map((r) => ({ code: r.code, amount: r.va[origin] })),
  );
}

// Rankings still use rounded cents, even when the display distinguishes a
// positive contribution from zero.
export function contribution(amount: number, prose = false) {
  if (amount > 0 && amount < 0.005) return prose ? "less than €0.01" : "<€0.01";
  return money(amount);
}
