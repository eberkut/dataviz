import type { RaceData } from "./data";

export interface RaceState {
  index: number;
  delay: number;
  decision: "first" | "wait" | "reveal" | null;
}

export function readRace(params: URLSearchParams, count: number): RaceState {
  const index = Number(params.get("case"));
  const value = Number(params.get("delay") || 5);
  const decision = params.get("decision");
  return {
    index:
      Number.isInteger(index) && index >= 1 && index <= count ? index - 1 : 0,
    delay: Number.isFinite(value)
      ? Math.min(30, Math.max(1, Math.round(value)))
      : 5,
    decision:
      decision === "first" || decision === "wait" || decision === "reveal"
        ? decision
        : null,
  };
}

// A stable shuffle keeps the finish order out of the lane labels and shared links.
function lanes(index: number) {
  // Spread adjacent case IDs across the generator's range before the first draw.
  const mixed = Math.imul(index + 1, 0x9e3779b1);
  let seed = mixed ^ (mixed >>> 16);
  const order = [0, 1, 2, 3, 4];
  for (let i = 4; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 2 ** 32) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function clock(seconds: number) {
  const t = Math.round(seconds);
  return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
}

type Attempts = RaceData["cases"][number]["attempts"];

export function raceView(attempts: Attempts, state: RaceState) {
  const { delay, decision } = state;
  const first = attempts[0][0];
  const deadline = first + (decision === "first" ? 0 : delay * 60);
  // The same 35-minute axis fits every selected race in this edition.
  const end = Math.max(2100, deadline, decision ? attempts[4][0] : 0);
  const scale = Math.ceil(end / 300) * 300;
  const byDeadline = attempts.filter(([time]) => time <= deadline);
  const pass = attempts.find(([, passed]) => passed);
  let result = "One attempt is back. Would you take it?";
  if (decision) {
    if (!pass) result = "All five answers failed.";
    else if (pass[0] === first) result = "The first answer passed.";
    else if (pass[0] <= deadline)
      result = `The first answer failed. A pass arrived at ${clock(pass[0])}.`;
    else
      result = `No pass in time. The first pass arrived at ${clock(pass[0])}.`;
  }
  const rows = lanes(state.index).map((rank, i) => {
    const [time, pass] = attempts[rank];
    const visible = decision || rank === 0;
    return {
      letter: String.fromCharCode(65 + i),
      label: !decision
        ? rank === 0
          ? "Returned"
          : "Running"
        : pass
          ? "Passed"
          : "Failed",
      time: visible ? clock(time) : "—",
      width: (100 * (visible ? time : first)) / scale,
      late: !!decision && time > deadline,
    };
  });
  return { first, deadline, scale, result, rows, returned: byDeadline.length };
}

export function cohort(data: RaceData, delay: number) {
  const rows = [
    ["Random attempt", data.passes, data.groups * 5],
    ["First back", data.byDelay[0], data.groups],
    ["Within +" + delay + " min", data.byDelay[delay], data.groups],
    ["No time limit", data.ever, data.groups],
  ] as const;
  return rows.map(([name, count, total]) => ({
    name,
    count,
    total,
    rate: (100 * count) / total,
  }));
}
