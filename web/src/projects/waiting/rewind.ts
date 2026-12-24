import type { RewindData } from "./data";

const examples = [
  "Astropy #7166",
  "Django #11276",
  "Django #12155",
  "Django #13786",
  "Matplotlib #24637",
  "Pylint #7277",
  "SymPy #22456",
  "Astropy #8707",
];
export const names = { mini: "mini-SWE-agent", openHands: "OpenHands" };
export type Position = {
  framework: keyof typeof names;
  step: number;
  lane: number;
  reveal: boolean;
};

export function position(params: URLSearchParams): Position {
  const step = params.get("step");
  const lane = Number(params.get("lane"));
  return {
    framework: params.get("framework") === "openHands" ? "openHands" : "mini",
    step:
      step && /^-?\d+$/.test(step)
        ? Math.min(100, Math.max(1, Number(step)))
        : 25,
    lane:
      Number.isInteger(lane) && lane >= 1 && lane <= examples.length ? lane : 2,
    reveal: params.get("reveal") === "1",
  };
}

export function params(state: Position) {
  return {
    framework: state.framework,
    step: String(state.step),
    lane: String(state.lane),
    reveal: state.reveal ? "1" : "0",
  };
}

type Grade = "fail" | "pass" | "lost";
type Interval = { grade: Grade; start: number; end: number };

function lane(
  [stop, ...flips]: number[],
  index: number,
  { step, reveal }: Position,
) {
  const last = reveal ? stop! : Math.min(stop!, step);
  const intervals: Interval[] = [];
  let start = 1;
  let grade: Grade = "fail";
  for (const flip of flips) {
    if (flip > last) break;
    if (flip > start) intervals.push({ grade, start, end: flip - 1 });
    start = flip;
    grade = grade === "pass" ? "lost" : "pass";
  }
  intervals.push({ grade, start, end: last });
  const finished = last === stop;
  const passing =
    intervals.some(
      (i) => i.grade === "pass" && i.start <= step && step <= i.end,
    ) ||
    (step > last && grade === "pass");
  const status = passing ? "Pass" : "Fail";
  const history = intervals
    .map((span) => {
      const range =
        span.start === span.end ? span.start : `${span.start}–${span.end}`;
      return `${range} ${span.grade === "pass" ? "pass" : "fail"}`;
    })
    .join(", ");
  return {
    name: examples[index]!,
    intervals,
    status,
    history,
    finished,
    last,
    grade,
  };
}

export function playback(data: RewindData, state: Position) {
  const { framework, step, reveal } = state;
  const cohort = data[framework];
  const lanes = cohort
    .slice(0, examples.length)
    .map((row, i) => lane(row, i, state));
  let passing = 0;
  let final = 0;
  let gained = 0;
  let lost = 0;
  let avoided = 0;
  let total = 0;
  for (const [stop, ...flips] of cohort) {
    const now = flips.filter((flip) => flip <= step).length % 2;
    const finish = flips.length % 2;
    passing += now;
    final += finish;
    gained += Number(finish > now);
    lost += Number(finish < now);
    avoided += Math.max(0, stop! - step);
    total += stop!;
  }
  const limit = `with a limit of ${step} ${step === 1 ? "step" : "steps"}`;
  const answer = reveal
    ? `${passing} of ${cohort.length} pass with a ${step}-step limit. ${final} pass at the finish.`
    : `${passing} of ${cohort.length} would pass ${limit}`;
  const result = reveal
    ? `By the finish, ${lost} lost a pass and ${gained} gained one. ${passing - lost} passed at both points.`
    : "";
  const savings = reveal
    ? `${((100 * avoided) / total).toFixed(1)}% of ${total.toLocaleString("en-US")} recorded steps avoided. Step length and cost vary.`
    : "";
  return {
    lanes,
    passing,
    limit,
    answer,
    result,
    savings,
    selected: lanes[state.lane - 1]!,
  };
}

const colors = { fail: "#69738b", pass: "#79dcb2", lost: "url(#lost)" };

// Keep each change, including gains and losses that cancel in the total.
function trace(cohort: number[][]) {
  const gains = Array<number>(101).fill(0);
  const losses = Array<number>(101).fill(0);
  for (const [, ...flips] of cohort)
    flips.forEach((step, index) => {
      const counts = index % 2 ? losses : gains;
      counts[step]! += 1;
    });
  const values = [0];
  for (let step = 1; step <= 100; step++)
    values.push(values[step - 1]! + gains[step]! - losses[step]!);
  return { values, gains, losses };
}

// One short stroke per change, centred on the same step as the curve.
function marks(counts: number[], direction: number) {
  return counts
    .map((count, step) =>
      Array.from(
        { length: count },
        (_, i) => `M${step} ${direction * (i + 1)}m-.35 0h.7`,
      ).join(""),
    )
    .join("");
}

// Keep both scales fixed when the reader switches frameworks.
export function curves(data: RewindData) {
  const mini = trace(data.mini);
  const openHands = trace(data.openHands);
  const ceiling =
    Math.ceil(Math.max(1, ...mini.values, ...openHands.values) / 50) * 50;
  const above = Math.max(...mini.gains, ...openHands.gains) + 1;
  const below = Math.max(...mini.losses, ...openHands.losses) + 1;
  const viewBox = `0 -${above} 100 ${above + below}`;
  function plot({ values, gains, losses }: ReturnType<typeof trace>) {
    return {
      values,
      gains,
      losses,
      finish: values[100]!,
      path: values
        .map((n, i) => (i ? "L" : "M") + i + " " + (ceiling - n))
        .join(""),
      rising: marks(gains, -1),
      falling: marks(losses, 1),
    };
  }
  return {
    ceiling,
    viewBox,
    above,
    below,
    mini: plot(mini),
    openHands: plot(openHands),
  };
}

function exportCurve(data: RewindData, state: Position, x: number) {
  const series = curves(data);
  const { ceiling } = series;
  const { values, finish, path, rising, falling, gains, losses } =
    series[state.framework];
  const y = (count: number) => 488 - (count * 210) / ceiling;
  const count = values[state.step]!;
  return `<g font-size="21">
<text x="54" y="315" font-weight="bold">Passing runs</text>
<text x="54" y="362">Limit · ${count}</text>
<text x="54" y="400">Finish · ${finish}</text>
${[0, ceiling / 2, ceiling].map((n) => `<text x="293" y="${y(n) + 7}" text-anchor="end">${n}</text><path d="M312 ${y(n)}h800" stroke="#adb2bc"/>`).join("")}
<path d="M312 ${y(finish)}h800" stroke="#1b2546" stroke-dasharray="7 5" stroke-width="2"/>
<svg x="312" y="278" width="800" height="210" viewBox="0 0 100 ${ceiling}" preserveAspectRatio="none">
<path d="${path}V${ceiling}H0Z" fill="#79dcb2" fill-opacity=".52"/>
<path d="${path}" fill="none" stroke="#1b2546" stroke-width="4" vector-effect="non-scaling-stroke"/>
</svg>
<path d="M${x} 256v358" stroke="#ffcb47" stroke-width="4"/>
<svg x="312" y="506" width="800" height="108" viewBox="${series.viewBox}" preserveAspectRatio="none" overflow="visible" stroke-width=".75">
<path d="M0 0H100" stroke="#69738b" stroke-width=".2"/>
<path d="${rising}" stroke="#136753"/><path d="${falling}" stroke="#9f3c1a"/>
</svg>
<text x="54" y="530" font-weight="bold">Step ${state.step - 1} → ${state.step}</text>
<text x="54" y="563" fill="#136753">↑ ${gains[state.step]} gained a pass</text>
<text x="54" y="596" fill="#9f3c1a">↓ ${losses[state.step]} lost a pass</text>
<circle cx="${x}" cy="${y(count)}" r="8" fill="#ffcb47" stroke="#1b2546" stroke-width="3"/>
<text x="54" y="633">Examples</text>
<text x="1112" y="633" text-anchor="end" font-size="18">Each block above marks a change since the preceding step.</text></g>`;
}

// Only local labels and numeric values enter the standalone image.
export function illustration(
  data: RewindData,
  state: Position,
  edition: string,
) {
  const { lanes, answer, result, savings, selected } = playback(data, state);
  const x = 312 + 8 * state.step;
  const offset = state.reveal ? 392 : 0;
  const height = 940 + offset;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}" fill="#1b2546" font-family="sans-serif" font-size="24">
<title>Rewind · ${names[state.framework]} · ${answer}</title>
<defs><pattern id="lost" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#ffb387"/><path d="M0 8L8 0" stroke="#1b2546" stroke-width="2"/></pattern></defs>
<rect width="1200" height="${height}" fill="#faf8f1"/>
<text x="54" y="58" font-family="monospace">ARE WE THERE YET?   /   REWIND   /   ${edition}</text>
<text x="54" y="126" font-family="serif" font-size="34">${answer}</text>
<text x="54" y="175">${names[state.framework]} · Qwen3-Coder-30B-A3B · SWE-bench Verified · ${lanes.length} handpicked examples</text>
<text x="54" y="241" font-size="20">Model steps</text>
${[0, 25, 50, 75, 100].map((t) => `<text x="${312 + t * 8}" y="241" text-anchor="middle">${t}</text>`).join("")}
${state.reveal ? exportCurve(data, state, x) : ""}
<g transform="translate(0 ${offset})">
${lanes
  .map(
    (row, i) => `<g transform="translate(0 ${280 + i * 48})">
<text x="54" y="8" font-weight="${row === selected ? "bold" : "normal"}">${row.name}</text>
<path d="M312 0h800" stroke="#b1b5bf" stroke-dasharray="4 5"/>
${row.intervals.map(({ start, end, grade }) => `<rect x="${312 + (start - 1) * 8}" y="-10" width="${(end - start + 1) * 8}" height="20" fill="${colors[grade]}" stroke="#1b2546"/>`).join("")}
${row.finished ? `<path d="M${312 + row.last * 8} -15v30" stroke="#1b2546" stroke-width="3"/>` : ""}
</g>`,
  )
  .join("")}
<path d="M${x} 256v385" stroke="#1b2546" stroke-width="6"/><path d="M${x} 256v385" stroke="#ffcb47" stroke-width="4"/>
${(["fail", "pass", "lost"] as const).map((grade, i) => `<rect x="${54 + i * 238}" y="679" width="38" height="16" stroke="#1b2546" fill="${colors[grade]}"/><text x="${103 + i * 238}" y="696">${["No pass yet", "Passing", "Pass lost"][i]}</text>`).join("")}
<text x="784" y="696">│ Run ends</text>
<text x="54" y="760">${result || "The replay stops at your step limit."}</text>
<text x="54" y="800" font-size="22">${savings || "Each step is one model response, including its tool calls."}</text>
<text x="54" y="860" font-size="20">Recorded grades were hidden from the agents. Runs that ended earlier keep their last grade.</text>
<text x="54" y="894" font-size="20">Source: Cim, Topcu and Kandemir · Termination Lag (CC BY 4.0) · eberkut.github.io/dataviz</text>
</g></svg>`;
}
