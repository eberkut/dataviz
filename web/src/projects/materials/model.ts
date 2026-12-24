import type { Cell, Data } from "./schema";

export type { Cell, Data } from "./schema";
export const firstYear = 2010;
export const metals = {
  copper: "Copper",
  iron: "Iron",
  aluminium: "Aluminium",
  nickel: "Nickel",
};
export type Metal = keyof typeof metals;
export const codes = {
  copper: "MF221",
  iron: "MF21",
  aluminium: "MF227",
  nickel: "MF222",
} as const satisfies Record<Metal, string>;
export const countries = {
  AT: "Austria",
  BG: "Bulgaria",
  FI: "Finland",
  FR: "France",
  IT: "Italy",
  PL: "Poland",
  PT: "Portugal",
  RO: "Romania",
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
  zoom: boolean;
};

export const canZoom = (metal: Metal) =>
  metal === "aluminium" || metal === "nickel";

export function readState(params: URLSearchParams, data: Data): State {
  const view = params.get("view") === "countries" ? "countries" : "products";
  const metal = view === "products" ? params.get("metal") : null;
  const country = view === "countries" ? params.get("country") : null;
  const year = params.get("year") ?? "";
  const latest = Number(data.latestCommonYear);
  const selectedYear = /^\d{4}$/.test(year) ? Number(year) : NaN;
  const selected =
    metal && Object.hasOwn(metals, metal) ? (metal as Metal) : "copper";
  return {
    view,
    metal: selected,
    country:
      country && Object.hasOwn(countries, country)
        ? (country as Country)
        : "FR",
    year:
      selectedYear >= firstYear && selectedYear <= latest
        ? selectedYear
        : latest,
    zoom: canZoom(selected) && params.get("zoom") === "1",
  };
}

export function writeState({ view, metal, country, year, zoom }: State) {
  const params = new URLSearchParams({ view });
  if (view === "products") params.set("metal", metal);
  else params.set("country", country);
  params.set("year", String(year));
  if (view === "products" && canZoom(metal) && zoom) params.set("zoom", "1");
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

// Each axis covers the entire selectable period, including the magnified view.
function upperBound(cells: Cell[], step: number) {
  const max = Math.max(...cells.map(({ t }) => Math.abs(t ?? 0)));
  return Math.max(1, Math.ceil(max / step)) * step;
}

export function fullScale(data: Data) {
  return upperBound(
    years(data).flatMap((year) =>
      Object.values(data.products[year]).flatMap((row) => [
        row.CPA_F,
        row.groups,
      ]),
    ),
    10_000_000,
  );
}

export function detailScale(data: Data, metal: Metal) {
  return upperBound(
    years(data).flatMap((year) => {
      const row = product(data, { year, metal });
      return [row.CPA_F, row.groups];
    }),
    1_000_000,
  );
}

export function countryScale(data: Data) {
  return upperBound(
    years(data).flatMap((year) =>
      Object.values(data.countries[year]).flatMap((row) => [row.DE, row.RMC]),
    ),
    10_000_000,
  );
}

export function gapScale(data: Data, metal: Metal) {
  return upperBound(
    years(data).map((year) => product(data, { year, metal }).gap),
    100_000,
  );
}
