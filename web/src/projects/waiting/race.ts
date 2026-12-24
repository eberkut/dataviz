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

function elapsed(seconds: number) {
  if (seconds < 0.5) return "under a second";
  if (seconds < 59.5) return Math.round(seconds) + " s";
  return clock(seconds);
}

export function raceView(attempts: Attempts, state: RaceState) {
  const { delay, decision } = state;
  const first = attempts[0][0];
  const deadline = first + (decision === "first" ? 0 : delay * 60);
  // Extend the baseline in five-minute steps for longer deadlines.
  const end = Math.max(2100, deadline, decision ? attempts[4][0] : 0);
  const scale = Math.ceil(end / 300) * 300;
  const byDeadline = attempts.filter(([time]) => time <= deadline);
  const firstPass = attempts.findIndex(([, passed]) => passed);
  const order = lanes(state.index);
  const lane = (rank: number) => String.fromCharCode(65 + order.indexOf(rank));
  let interval = `${delay} min extra`;
  let span = deadline - first;
  let result = "Use the first solution or wait?";
  let context = "Choose now to see how all five runs finished.";
  if (decision) {
    const cutoff = clock(deadline);
    const choice =
      decision === "first"
        ? `You used the first solution at ${cutoff}.`
        : decision === "wait"
          ? `You waited until ${cutoff}.`
          : "All five results.";
    let outcome = "All five solutions failed.";
    interval = "No solution passed";
    span = 0;
    if (firstPass === 0) {
      outcome = "The first solution passed.";
      interval = `${lane(0)} passed first`;
    } else if (firstPass > 0) {
      const time = attempts[firstPass][0];
      span = time - first;
      interval = `${lane(0)} failed → ${lane(firstPass)} passed · +${elapsed(span)}`;
      const gap = Math.abs(time - deadline);
      const margin =
        gap === 0
          ? "right on the deadline"
          : elapsed(gap) + (time > deadline ? " late" : " early");
      const arrival = `${lane(firstPass)}’s passing solution arrived at ${clock(time)}, ${decision === "first" ? elapsed(span) + " later" : margin}.`;
      outcome =
        time <= deadline
          ? arrival
          : (decision === "first" ? "It failed. " : "No pass in time. ") +
            arrival;
    }
    result = choice + " " + outcome;
    const passes = byDeadline.filter(([, passed]) => passed).length;
    context = `${byDeadline.length} of 5 finished by ${cutoff}. ${passes} passed in time.`;
    if (passes && passes < byDeadline.length)
      context += ` Testing finds a passing solution. Pick at random and the chance of passing is ${passes} in ${byDeadline.length}.`;
  }
  const rows = order.map((rank, i) => {
    const [time, pass] = attempts[rank];
    const visible = decision || rank === 0;
    return {
      letter: String.fromCharCode(65 + i),
      milestone: !!decision && (rank === 0 || rank === firstPass),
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
  return {
    first,
    deadline,
    scale,
    interval,
    intervalWidth: (100 * span) / scale,
    result,
    context,
    rows,
    returned: byDeadline.length,
  };
}

export function cohort(
  data: RaceData,
  delay: number,
  blindSixtieths: number[],
) {
  const rows = [
    ["Random attempt", data.passes, data.groups * 5],
    ["First solution", data.byDelay[0], data.groups],
    ["Blind pick at +" + delay + " min", null, data.groups],
    ["Perfect checker at +" + delay + " min", data.byDelay[delay], data.groups],
    ["Perfect checker, no time limit", data.ever, data.groups],
  ] as const;
  return rows.map(([name, count, total]) => ({
    name,
    count,
    total,
    // Sixty divides evenly among any one to five timely answers.
    rate: (100 * (count ?? blindSixtieths[delay] / 60)) / total,
  }));
}

// Compare rates before rounding. At five minutes, subtracting the displayed
// rates would understate the gain from a perfect checker by 0.01 points.
export function raceGaps(rates: ReturnType<typeof cohort>) {
  const change = (rate: number) =>
    (rate - rates[1].rate)
      .toLocaleString("en-US", {
        signDisplay: "exceptZero",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
      .replace("-", "−");
  return { checked: change(rates[3].rate), blind: change(rates[2].rate) };
}

// A rescue counts once per group, even when several later answers pass.
export function rescues(data: RaceData, delay: number) {
  const examples = data.cases.filter(({ attempts }) => {
    const [first, passed] = attempts[0];
    return (
      !passed &&
      attempts.some(([time, grade]) => grade && time <= first + delay * 60)
    );
  }).length;
  return [
    { label: "Handpicked races", count: examples, total: data.cases.length },
    {
      label: "All qualifying races",
      count: data.byDelay[delay] - data.byDelay[0],
      total: data.groups,
    },
  ].map(({ label, count, total }) => ({
    label,
    share: (100 * count) / total,
    number: `${count.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`,
  }));
}
