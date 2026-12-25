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
  const text = `Counting each task equally: ${signed(equal)} points. No interval calculated.`;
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

// Keep all time budgets on the same symmetric scale, including the run intervals.
export function gapLimit(grid: GridData, equal: number[][]) {
  let extent = 0;
  grid.forEach((row, i) =>
    row.forEach((cell, j) => {
      const { gap, lo, hi } = compare(cell);
      extent = Math.max(
        extent,
        Math.abs(gap),
        Math.abs(lo),
        Math.abs(hi),
        Math.abs(equal[i][j]),
      );
    }),
  );
  return Math.max(5, Math.ceil(extent / 5) * 5);
}

export function gapMarks(
  limit: number,
  run: number,
  task: number,
  lo: number,
  hi: number,
) {
  const x = (n: number) => 50 + (50 * n) / limit + "%";
  const point = (n: number, y: number) =>
    `<circle cx="${x(n)}" cy="${y}%" r="5" fill="#1b2546" stroke="#faf8f1" stroke-width="1.5"/>`;
  return `<rect width="50%" height="100%" fill="#ffe5d4"/><rect x="50%" width="50%" height="100%" fill="#d6f4e7"/>
  <g stroke="#1b2546">
    <line x1="50%" x2="50%" y2="100%"/>
    <line x2="100%" y1="50%" y2="50%" stroke="#faf8f1" stroke-width="3"/>
    <line x1="${x(lo)}" x2="${x(hi)}" y1="25%" y2="25%" stroke-width="3"/>
    <line x1="${x(lo)}" x2="${x(lo)}" y1="17%" y2="33%"/>
    <line x1="${x(hi)}" x2="${x(hi)}" y1="17%" y2="33%"/>
  </g>${point(run, 25)}${point(task, 75)}`;
}
