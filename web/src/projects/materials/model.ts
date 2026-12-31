import { categories, categoryCodes, type Category } from "./categories";
import type { Cell, Data } from "./schema";

export { categories, categoryCodes, type Category };
export type { Cell, Data } from "./schema";
export const firstYear = 2010;
export const metals = {
  all: "All metal ores",
  iron: "Iron",
  copper: "Copper",
  nickel: "Nickel",
  lead: "Lead",
  zinc: "Zinc",
  tin: "Tin",
  gold: "Gold",
  silver: "Silver",
  platinum: "Platinum and other precious metals",
  aluminium: "Bauxite and other aluminium ores",
  uranium: "Uranium and thorium",
  other: "Other non-ferrous metals",
};
export type Metal = keyof typeof metals;
export const codes = {
  all: "MF2",
  iron: "MF21",
  copper: "MF221",
  nickel: "MF222",
  lead: "MF223",
  zinc: "MF224",
  tin: "MF225",
  gold: "MF2261",
  silver: "MF2262",
  platinum: "MF2263",
  aluminium: "MF227",
  uranium: "MF228",
  other: "MF229",
} as const satisfies Record<Metal, string>;
export const countries = {
  AT: "Austria",
  BE: "Belgium",
  BG: "Bulgaria",
  HR: "Croatia",
  CY: "Cyprus",
  CZ: "Czechia",
  DK: "Denmark",
  EE: "Estonia",
  FI: "Finland",
  FR: "France",
  DE: "Germany",
  EL: "Greece",
  HU: "Hungary",
  IE: "Ireland",
  IT: "Italy",
  LV: "Latvia",
  LT: "Lithuania",
  LU: "Luxembourg",
  MT: "Malta",
  NL: "Netherlands",
  PL: "Poland",
  PT: "Portugal",
  RO: "Romania",
  SK: "Slovakia",
  SI: "Slovenia",
  ES: "Spain",
  SE: "Sweden",
};
export type Country = keyof typeof countries;
export type Product = Data["products"][number][(typeof codes)[Metal]];
export type CountryRow = Data["countries"][number][Country];
export type State = {
  view: "products" | "countries";
  year: number;
  metal: Metal;
  country: Country;
  category: Category;
};

export function readState(params: URLSearchParams, data: Data): State {
  const view = params.get("view") === "countries" ? "countries" : "products";
  const metal = view === "products" ? params.get("metal") : null;
  const category = view === "products" ? params.get("category") : null;
  const country = view === "countries" ? params.get("country") : null;
  const year = params.get("year") ?? "";
  const latest = data.latestCommonYear;
  const selectedYear = /^\d{4}$/.test(year) ? Number(year) : NaN;
  return {
    view,
    metal: metal && Object.hasOwn(metals, metal) ? (metal as Metal) : "all",
    category:
      category && Object.hasOwn(categories, category)
        ? (category as Category)
        : "CPA_F",
    country:
      country && Object.hasOwn(countries, country)
        ? (country as Country)
        : "FR",
    year:
      selectedYear >= firstYear && selectedYear <= latest
        ? selectedYear
        : latest,
  };
}

export function writeState({ view, metal, country, year, category }: State) {
  const params = new URLSearchParams({ view });
  if (view === "products") params.set("metal", metal);
  else params.set("country", country);
  params.set("year", String(year));
  if (view === "products" && category !== "CPA_F")
    params.set("category", category);
  return params;
}

export function years(data: Data) {
  return Array.from(
    { length: data.latestCommonYear - firstYear + 1 },
    (_, i) => firstYear + i,
  );
}

export function product(
  data: Data,
  { year, metal }: Pick<State, "year" | "metal">,
) {
  return data.products[year][codes[metal]];
}

export function constructionComparison(data: Data, year: number) {
  const { MF21, MF221, MF2 } = data.products[year];
  const iron = MF21.CPA_F.t;
  const copper = MF221.CPA_F.t;
  const vehicles = MF2.CPA_C29.t;
  return iron === null || copper === null || vehicles === null
    ? null
    : { construction: iron + copper, vehicles };
}

export function ranked(data: Data, state: Pick<State, "year" | "metal">) {
  const row = product(data, state);
  // Stable sorting preserves CPA order for ties. Even a negative adjustment is known.
  return categoryCodes
    .map((code) => ({ code, cell: row[code] }))
    .sort(
      (a, b) =>
        (b.cell.t ?? Number.MIN_SAFE_INTEGER) -
        (a.cell.t ?? Number.MIN_SAFE_INTEGER),
    );
}

// Do not infer a change across an incomplete year or break a tie by CPA order.
export function leaderChanges(data: Data, metal: Metal) {
  const leaders = years(data).map((year) => {
    const rows = ranked(data, { metal, year });
    if (rows.at(-1)!.cell.t === null || rows[0].cell.t === rows[1].cell.t)
      return null;
    return rows[0].code;
  });
  if (leaders.includes(null)) return null;
  return leaders.filter((code, i) => i > 0 && code !== leaders[i - 1]).length;
}

export function country(
  data: Data,
  { year, country }: Pick<State, "year" | "country">,
) {
  return data.countries[year][country];
}

export function ratio(numerator: Cell, denominator: Cell) {
  return numerator.t === null || denominator.t === null || denominator.t <= 0
    ? null
    : numerator.t / denominator.t;
}

export function countryScale(data: Data) {
  const values = years(data).flatMap((year) =>
    Object.values(data.countries[year]).flatMap(({ DE, RMC }) => [
      DE.t ?? 0,
      RMC.t ?? 0,
    ]),
  );
  const step = 10_000_000;
  return Math.max(1, Math.ceil(Math.max(...values) / step)) * step;
}
