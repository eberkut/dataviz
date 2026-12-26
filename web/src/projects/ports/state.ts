export const floors = [0, 100_000, 250_000, 1_000_000];

export interface State {
  year: number;
  scope: "eu" | "all";
  country: string;
  floor: number;
  weight: "equal" | "pooled";
  split: boolean;
  port: string;
  peer: string;
  history: boolean;
}

export const opening: Omit<State, "year"> = {
  scope: "eu",
  country: "",
  floor: 100_000,
  weight: "equal",
  split: true,
  port: "",
  peer: "",
  history: false,
};

// The model resolves year, country and port codes against the selected edition.
export function parseState(params: URLSearchParams): Partial<State> {
  const year = params.get("year") ?? "";
  return {
    year: /^\d{4}$/.test(year) ? Number(year) : undefined,
    scope: params.get("scope") === "all" ? "all" : "eu",
    country: params.get("country") ?? "",
    floor:
      floors.find((floor) => String(floor) === params.get("floor")) ??
      opening.floor,
    weight: params.get("weight") === "pooled" ? "pooled" : "equal",
    split: params.get("split") !== "0",
    port: params.get("port") ?? "",
    peer: params.get("peer") ?? "",
    history: params.get("history") === "1",
  };
}

export function parameters(state: State) {
  // Keep the focus year stable after the next annual release.
  const params = new URLSearchParams({ year: String(state.year) });
  for (const key of Object.keys(opening) as (keyof typeof opening)[]) {
    const value = state[key];
    if (value !== opening[key])
      params.set(
        key,
        String(typeof value === "boolean" ? Number(value) : value),
      );
  }
  return params;
}
