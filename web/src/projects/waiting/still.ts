import type { GridData } from "./data";

export interface StillState {
  elapsed: number;
  left: number;
  decision: "wait" | "restart" | null;
}
function minutes(value: string | null, min: number, max: number) {
  const n = Number(value || 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : 10;
}
export function readStill(params: URLSearchParams): StillState {
  const decision = params.get("decision");
  return {
    elapsed: minutes(params.get("elapsed"), 0, 30),
    left: minutes(params.get("left"), 1, 45),
    decision: decision === "wait" || decision === "restart" ? decision : null,
  };
}

export function compare([
  both,
  onlyWait,
  onlyRestart,
  neither,
  lo,
  hi,
  omitted,
]: GridData[number][number]) {
  const pairs = both + onlyWait + onlyRestart + neither;
  const wait = (100 * (both + onlyWait)) / pairs;
  const restart = (100 * (both + onlyRestart)) / pairs;
  const gap = (100 * (onlyWait - onlyRestart)) / pairs;
  const direction = lo > 0 ? "wait" : hi < 0 ? "restart" : "unclear";
  return { pairs, wait, restart, gap, lo, hi, direction, omitted };
}

export function signed(value: number) {
  // Keep the sign of a near-zero estimate or interval endpoint visible.
  const rounded = value.toFixed(value !== 0 && Math.abs(value) < 0.005 ? 4 : 2);
  return (Number(rounded) > 0 ? "+" : "") + rounded.replace("-", "−");
}

export function oppositeSigns(gap: number, equal: number) {
  return gap * equal < 0;
}

export function taskEstimate(gap: number, equal: number) {
  const reversed = oppositeSigns(gap, equal);
  const text = `Equal task weights: ${signed(equal)} points. No interval calculated.${reversed ? " Opposite signs." : ""}`;
  return { reversed, text };
}

// Count by the sign of the run-weighted estimate, even if its interval spans zero.
export function disagreementText(wait: number, restart: number) {
  if (!wait && !restart) return "";
  if (wait && restart)
    return `By run, ${wait} favour waiting and ${restart} favour restarting. By task, each flips.`;
  const count = wait + restart;
  const scope = count === 1 ? "In that cell" : `In all ${count}`;
  return wait
    ? `${scope}, the gap favours waiting by run and restarting by task.`
    : `${scope}, the gap favours restarting by run and waiting by task.`;
}

// Grey cells include zero in the interval.
export function shade(gap: number, direction: string) {
  if (direction === "unclear") return "#e0e1e2";
  const i = Math.min(3, Math.floor(Math.abs(gap) / 4));
  return direction === "wait"
    ? ["#a6e6c9", "#64d1a5", "#299d80", "#006857"][i]
    : ["#ffd7bc", "#ffb387", "#ed8058", "#bd4323"][i];
}
