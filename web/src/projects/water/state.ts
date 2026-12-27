import type { Data } from "./model";

export const months = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

// The seven non-empty keys follow the column order in the snapshot.
export const uses: Record<string, string> = {
  "": "Tous les usages",
  canaux: "Canaux",
  elevage: "Élevage",
  energie: "Énergie",
  industrie: "Industrie",
  irrigation: "Irrigation",
  residentiel: "Résidentiel",
  tertiaire: "Tertiaire",
};

export interface State {
  basin: string;
  use: string;
  month: number;
  view: "partage" | "almanach" | "bassins";
}

export const defaults: State = {
  basin: "",
  use: "",
  month: 7,
  view: "partage",
};

export function parseState(params: URLSearchParams, data: Data): State {
  const basin = params.get("bassin") ?? "";
  const use = params.get("usage") ?? "";
  const month = params.get("mois") ?? "";
  const view = params.get("vue");
  return {
    basin: Object.hasOwn(data.basins, basin) ? basin : "",
    use: Object.hasOwn(uses, use) ? use : "",
    month: /^([1-9]|1[0-2])$/.test(month) ? Number(month) : defaults.month,
    view: view === "almanach" || view === "bassins" ? view : defaults.view,
  };
}

export function parameters(state: State) {
  const params = new URLSearchParams();
  if (state.basin) params.set("bassin", state.basin);
  if (state.use) params.set("usage", state.use);
  if (state.month !== defaults.month) params.set("mois", String(state.month));
  if (state.view !== defaults.view) params.set("vue", state.view);
  return params;
}

export const shortMonths = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];
