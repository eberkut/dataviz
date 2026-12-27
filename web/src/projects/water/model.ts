import * as z from "zod/mini";
import { months, uses, type State } from "./state";

const sectors = Object.keys(uses).filter(Boolean);
// Even national totals multiplied by 100 for percentages must stay exact.
const limit = Math.floor(
  Number.MAX_SAFE_INTEGER / (40 * sectors.length * months.length * 100),
);
const volume = z.int().check(z.minimum(0), z.maximum(limit));
const pair = z.tuple([volume, volume]).check(z.refine(([w, c]) => c <= w));
const series = z.array(pair).check(z.length(months.length));
const account = z.array(z.nullable(series)).check(
  z.length(sectors.length),
  z.refine((rows) =>
    rows.every((row, i) => row !== null || sectors[i] === "energie"),
  ),
);
const snapshot = z.strictObject({
  edition: z.literal("2020"),
  basins: z.record(z.string().check(z.minLength(1)), account),
});

export function parseSnapshot(raw: unknown) {
  const data = snapshot.parse(raw);
  if (
    Object.keys(data.basins).length !== 40 ||
    Object.hasOwn(data.basins, "France métropolitaine")
  )
    throw Error("Expected 40 local basin accounts");
  return data;
}

export type Data = z.infer<typeof snapshot>;
type Series = z.infer<typeof series>;

export interface Observation {
  withdrawn: number | null;
  consumed: number | null;
  withdrawalShare: number | null;
  consumptionShare: number | null;
  litres: number | null;
  comparison: "higher" | "lower" | "equal" | null;
}

export interface Profile {
  basin: string;
  months: Observation[];
  annual: { withdrawn: number; consumed: number } | null;
}

export interface Selection {
  state: State;
  profile: Profile;
  profiles: Profile[];
  current: Observation;
  allUses: Observation;
  byUse: Record<string, Observation>;
  counts: {
    higher: number;
    lower: number;
    equal: number;
    eligible: number;
    missing: number;
    zero: number;
  }[];
}

function profile(data: Data, basin: string, use: string): Profile {
  const accounts = basin ? [data.basins[basin]] : Object.values(data.basins);
  const rows = accounts.flatMap((account) =>
    account.filter(
      (row, i): row is Series => row !== null && (!use || sectors[i] === use),
    ),
  );

  // Keep the source hundredths through aggregation and exact share comparisons.
  const totals = months.map((_, month) => {
    let w = 0,
      c = 0;
    for (const row of rows) {
      w += row[month][0];
      c += row[month][1];
    }
    return { w, c };
  });
  const W = totals.reduce((sum, { w }) => sum + w, 0);
  const C = totals.reduce((sum, { c }) => sum + c, 0);
  return {
    basin,
    annual: rows.length ? { withdrawn: W / 100, consumed: C / 100 } : null,
    months: totals.map(({ w, c }) => {
      const delta = BigInt(c) * BigInt(W) - BigInt(w) * BigInt(C);
      return {
        withdrawn: rows.length ? w / 100 : null,
        consumed: rows.length ? c / 100 : null,
        withdrawalShare: W ? (100 * w) / W : null,
        consumptionShare: C ? (100 * c) / C : null,
        litres: w ? (100 * c) / w : null,
        comparison:
          !W || !C
            ? null
            : delta > 0
              ? "higher"
              : delta < 0
                ? "lower"
                : "equal",
      };
    }),
  };
}

export function select(data: Data, state: State): Selection {
  const profiles = Object.keys(data.basins)
    .sort((a, b) => a.localeCompare(b, "fr"))
    .map((basin) => profile(data, basin, state.use));
  const selected =
    profiles.find((row) => row.basin === state.basin) ??
    profile(data, "", state.use);
  const counts = months.map((_, i) => {
    const count = {
      higher: 0,
      lower: 0,
      equal: 0,
      eligible: 0,
      missing: 0,
      zero: 0,
    };
    for (const row of profiles) {
      const comparison = row.months[i].comparison;
      if (comparison) {
        count[comparison]++;
        count.eligible++;
      } else if (row.annual) count.zero++;
      else count.missing++;
    }
    return count;
  });
  return {
    state,
    profiles,
    profile: selected,
    counts,
    current: selected.months[state.month - 1],
    allUses: (state.use ? profile(data, state.basin, "") : selected).months[
      state.month - 1
    ],
    byUse: Object.fromEntries(
      sectors.map((use) => [
        use,
        profile(data, state.basin, use).months[state.month - 1],
      ]),
    ),
  };
}

const decimal = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const format = (value: number) => decimal.format(value);
export const share = (value: number | null) =>
  value === null ? "Part indéfinie, total annuel nul" : format(value) + " %";
export const basinName = (basin: string) =>
  basin
    .replaceAll("''", "’")
    .replace("Ile-de-France", "Île-de-France")
    .replace("Languedoc Roussillon", "Languedoc-Roussillon") ||
  "France métropolitaine";

export function shareComparison(row: Observation) {
  if (!row.comparison) return "";
  if (row.comparison === "equal")
    return "Le mois représente la même part des deux totaux annuels.";
  const higher = row.comparison === "higher";
  const gap = Math.abs(row.consumptionShare! - row.withdrawalShare!);
  if (gap < 0.01)
    return `Avant arrondi, la part du mois est légèrement ${higher ? "supérieure" : "inférieure"} pour la consommation.`;
  const measure = higher ? "la consommation" : "les prélèvements";
  return `Le mois pèse davantage dans ${measure} (écart de ${format(gap)} point${gap >= 2 ? "s" : ""}).`;
}
