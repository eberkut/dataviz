import type { Data, Observation } from "../types";

export const months = [
  "2025-11",
  "2025-12",
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
  "2026-07",
  "2026-08",
  "2026-09",
  "2026-10",
];
export const dates = "Nov Dec Jan Feb Mar Apr May Jun Jul Aug Sep Oct"
  .split(" ")
  .map((label, i) => label + " " + months[i].slice(0, 4));
export const floors = [1000, 10000, 50000];
export const groups = ["Trade-off", "One leads both", "Mixed"];
export const opening = { pin: "FR", peer: "GB", month: 11, floor: 10000 };
export type State = typeof opening;
export type Places = Data["places"];
export type Year = Observation[];
const regions = new Intl.DisplayNames("en", {
  type: "region",
  fallback: "none",
});
export const name = (code: string) =>
  code === "GB" ? "United Kingdom" : (regions.of(code) ?? code);
const subject = (code: string) =>
  (["GB", "NL", "US", "AE", "PH", "DO", "BS", "GM", "MV"].includes(code)
    ? "The "
    : "") + name(code);
export const count = (n: number) => n.toLocaleString("en-US");
export const speed = (row: Observation, digits = 2) =>
  (row[1] / 1e6).toFixed(digits);
export const rtt = (row: Observation) => (row[2] / 1000).toFixed(3);
export function eligible(year: Places[string], floor: number): year is Year {
  return year.every((row) => row !== null && row[0] >= floor);
}

export function parameters(state: State) {
  return new URLSearchParams({
    pin: state.pin,
    peer: state.peer,
    month: months[state.month],
    floor: String(state.floor),
  });
}
export function parse(params: URLSearchParams, places: Places): State {
  const pin = params.get("pin") ?? opening.pin;
  const peer = params.get("peer") ?? opening.peer;
  const month = months.indexOf(params.get("month") ?? months[opening.month]);
  const floor = floors.find(
    (n) => String(n) === (params.get("floor") ?? String(opening.floor)),
  );
  if (
    !floor ||
    month < 0 ||
    pin === peer ||
    [pin, peer].some(
      (c) => !Object.hasOwn(places, c) || !eligible(places[c], floors[0]),
    )
  )
    throw new Error(
      "Unknown place, month or minimum, or two identical places.",
    );
  return { pin, peer, month, floor };
}

// Positive means the first place led. Lower RTT is better.
export function leads(a: Observation, b: Observation) {
  return [Math.sign(a[1] - b[1]), Math.sign(b[2] - a[2])];
}
export function classify(a: Year, b: Year) {
  const [x, y] = leads(a[0], b[0]);
  if (
    !x ||
    !y ||
    !a.every((row, i) => {
      const [u, v] = leads(row, b[i]);
      return x === u && y === v;
    })
  )
    return 2;
  return x === y ? 1 : 0;
}

export function coverage(places: Places, floor: number) {
  const rows: Record<string, Year> = {};
  for (const [code, year] of Object.entries(places))
    if (eligible(year, floor)) rows[code] = year;
  const codes = Object.keys(rows).sort((a, b) =>
    name(a).localeCompare(name(b), "en"),
  );
  const totals = [0, 0, 0];
  let strong = 0;
  codes.forEach((code, i) => {
    const a = rows[code];
    for (const other of codes.slice(i + 1)) {
      const b = rows[other];
      const group = classify(a, b);
      totals[group]++;
      if (
        group === 0 &&
        a.every((r, j) =>
          [1, 2].every(
            (k) => 5 * Math.max(r[k], b[j][k]) >= 6 * Math.min(r[k], b[j][k]),
          ),
        )
      )
        strong++;
    }
  });
  return {
    floor,
    rows,
    codes,
    totals,
    strong,
    pairs: (codes.length * (codes.length - 1)) / 2,
  };
}
export type Panel = ReturnType<typeof coverage>;
export function partners(panel: Panel, pin: string) {
  const lists = groups.map((): string[] => []);
  if (panel.rows[pin])
    for (const code of panel.codes)
      if (code !== pin)
        lists[classify(panel.rows[pin], panel.rows[code])].push(code);
  return lists;
}

export function compare(panel: Panel, state: State) {
  const { pin, peer, month } = state;
  const a = panel.rows[pin],
    b = panel.rows[peer];
  if (!a || !b) return null;
  const [x, y] = leads(a[month], b[month]);
  const answer =
    x && x === y
      ? subject(x > 0 ? pin : peer) +
        " had faster downloads and a shorter round trip."
      : [
          x
            ? subject(x > 0 ? pin : peer) + " had faster downloads."
            : "Download speeds tied.",
          y
            ? subject(y > 0 ? pin : peer) + " had the shorter round trip."
            : "Round-trip times tied.",
        ].join(" ");
  const changes = months.flatMap((_, i) =>
    i && leads(a[i], b[i]).some((v, k) => v !== leads(a[i - 1], b[i - 1])[k])
      ? [i]
      : [],
  );
  const digits = x && speed(a[month]) === speed(b[month]) ? 6 : 2;
  const group = classify(a, b);
  const label =
    group === 2
      ? dates[month] + " · Mixed year"
      : groups[group] + " · All 12 months";
  return { a, b, answer, changes, digits, group, label };
}
export function shortfall(places: Places, state: State) {
  return [state.pin, state.peer]
    .filter((c) => !eligible(places[c], state.floor))
    .map((c) => {
      const counts = places[c].map((r) => r![0]);
      const low = Math.min(...counts);
      return (
        subject(c) +
        " had " +
        count(low) +
        " tests in " +
        dates[counts.indexOf(low)] +
        ", " +
        count(state.floor - low) +
        " short of " +
        count(state.floor) +
        "."
      );
    })
    .join(" ");
}
export function overview(panel: Panel) {
  const [trade, both, mixed] = panel.totals;
  return `Across ${panel.codes.length} places with at least ${count(panel.floor)} tests each month, ${count(trade)} of ${count(panel.pairs)} pairs had a trade-off all year. One place led both measures in ${count(both)} pairs. The other ${count(mixed)} were mixed, including ties.`;
}
