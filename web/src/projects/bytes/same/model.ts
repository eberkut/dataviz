export const defaults = {
  requests: 10,
  mb: 10,
  a: 100,
  b: 1000,
  waitA: 10,
  waitB: 80,
};
export type Selection = typeof defaults;
export const bounds = {
  requests: 1000,
  mb: 1000,
  a: 10000,
  b: 10000,
  waitA: 500,
  waitB: 500,
};
export function parse(params: URLSearchParams) {
  const state = { ...defaults };
  for (const key of Object.keys(state) as (keyof Selection)[]) {
    const value = params.get(key);
    if (value === null) continue;
    if (!/^[1-9]\d*$/.test(value) || Number(value) > bounds[key])
      throw Error("Invalid connection");
    state[key] = Number(value);
  }
  return state;
}
export function encode(s: Selection) {
  return new URLSearchParams(Object.entries(s).map(([k, v]) => [k, String(v)]));
}
export function number(value: number) {
  return value.toLocaleString("en-US", { maximumFractionDigits: 3 });
}
export function time(ms: number) {
  if (ms >= 1000) return number(ms / 1000) + " s";
  if (ms > 0 && ms < 0.001) return "under 0.001 ms";
  return number(ms) + " ms";
}
export function compare(s: Selection) {
  const { a, b, waitA, waitB, mb, requests } = s;
  const bits = 8000 * mb;
  const row = (name: string, rate: number, wait: number) => {
    const moving = bits / rate;
    const waiting = requests * wait;
    return { name, rate, wait, moving, waiting, total: moving + waiting };
  };
  // Compare in integer units before rounding the two delivery times.
  const fixed = bits * (b - a);
  const slope = (waitA - waitB) * a * b;
  const delta = fixed + requests * slope;
  const rows = [row("A", a, waitA), row("B", b, waitB)];
  const gap = Math.abs(delta) / (a * b);
  const winner = delta > 0 ? "B" : "A";
  const outcome =
    delta === 0
      ? "Both finish together."
      : winner + " finishes " + time(gap) + " earlier.";
  const cross = slope === 0 ? 0 : -fixed / slope;
  const early = slope > 0 ? "A" : "B";
  const late = slope > 0 ? "B" : "A";
  let threshold: string;
  if (cross >= 1 && cross <= bounds.requests) {
    const last = Math.ceil(cross) - 1,
      first = Math.floor(cross) + 1;
    threshold = [
      last > 0
        ? early +
          (last === 1
            ? " wins with one request."
            : " wins through " + number(last) + " requests.")
        : "",
      Number.isInteger(cross) ? "Tie at " + number(cross) + "." : "",
      first <= bounds.requests
        ? late + " wins from " + number(first) + " onward."
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  } else
    threshold =
      delta === 0
        ? "Both connections take the same time at every request count."
        : winner + " wins from 1 to 1,000 requests.";
  return { rows, requests, mb, outcome, threshold, cross };
}
export type Result = ReturnType<typeof compare>;
