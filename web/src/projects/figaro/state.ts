export const years = ["2024", "2023", "2022"];
export const industries: Record<string, string> = {
  C29: "Motor vehicles",
  C24: "Basic metals",
  "C10-12": "Food, beverages and tobacco",
  C27: "Electrical equipment",
  C28: "Machinery and equipment",
  C26: "Computers, electronics and optics",
  C21: "Pharmaceuticals",
  C30: "Other transport equipment",
  "C13-15": "Textiles, clothing and leather",
};

export const producers =
  "AT BE BG CY CZ DE DK EE EL ES FI FR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split(
    " ",
  );
export const origins = [
  ...producers,
  ..."AL AR AU BR CA CH CN ID IN JP KR ME MK MX NO RS RU SA TR UK US ZA".split(
    " ",
  ),
];

export const parts = ["direct", "home", "eu", "away"] as const;
export type Part = (typeof parts)[number];
export const labels: Record<Part, string> = {
  direct: "Producer",
  home: "Home suppliers",
  eu: "Other EU",
  away: "Outside EU",
};
export const cuts = {
  direct: "Producer only",
  domestic: "All domestic firms",
  withinEU: "All EU firms",
};
export type Cut = keyof typeof cuts;
export const orders = {
  country: "Country name",
  ...labels,
  domestic: "Total at home",
  withinEU: "Total in EU",
  abroad: "Suppliers abroad",
};
export type Order = keyof typeof orders;
const columns = [
  "country",
  ...parts,
  "domestic",
  "withinEU",
  "tax",
  "outputBn",
  "origin",
] as const;
export interface State {
  year: string;
  industry: string;
  producer: string;
  pin: string;
  cut: Cut;
  order: Order;
  origin: string;
  part: Part | "";
  view: "fold" | "connections";
  sort: (typeof columns)[number];
  desc: boolean;
}

export const defaults: State = {
  year: "2024",
  industry: "C29",
  producer: "",
  pin: "",
  cut: "domestic",
  order: "domestic",
  part: "",
  origin: "",
  view: "fold",
  sort: "country",
  desc: false,
};

export function parseState(params: URLSearchParams): State {
  function choice<T extends string>(key: keyof State, allowed: readonly T[]) {
    return allowed.find((value) => value === params.get(key));
  }
  const producer = choice("producer", producers) ?? "";
  const pin = choice("pin", producers) ?? "";
  const origin = choice("origin", origins) ?? "";
  const sort = choice("sort", columns);
  const usable =
    sort === "origin" && (!origin || origin === producer) ? undefined : sort;
  return {
    year: choice("year", years) ?? defaults.year,
    industry: choice("industry", Object.keys(industries)) ?? defaults.industry,
    producer,
    pin: pin === producer ? "" : pin,
    cut: choice("cut", Object.keys(cuts) as Cut[]) ?? defaults.cut,
    order: choice("order", Object.keys(orders) as Order[]) ?? defaults.order,
    origin: origin === producer ? "" : origin,
    part: choice("part", parts) ?? "",
    view: params.get("view") === "connections" ? "connections" : "fold",
    sort: usable ?? defaults.sort,
    desc: !!usable && params.get("desc") === "1",
  };
}

export function parameters(state: State) {
  const params = new URLSearchParams({
    year: state.year,
    industry: state.industry,
  });
  for (const key of [
    "producer",
    "pin",
    "cut",
    "order",
    "part",
    "origin",
    "view",
    "sort",
  ] as const) {
    if (state[key] !== defaults[key] || (key === "sort" && state.desc))
      params.set(key, state[key]);
  }
  if (state.desc) params.set("desc", "1");
  return params;
}
