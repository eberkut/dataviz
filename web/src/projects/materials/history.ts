import { line } from "d3";
import {
  categories,
  metals,
  product,
  ranked,
  ratio,
  years,
  type Data,
  type State,
} from "./model";
import { exact, share } from "./format";

const teal = "#00685e";
const clay = "#a63d1a";

// Keep the same two uses in view when the reader moves through time.
export function comparison(data: Data, s: State) {
  const other = ranked(data, { ...s, year: data.latestCommonYear }).find(
    ({ code }) => code !== s.category,
  )!.code;
  const series = years(data).map((year) => {
    const row = product(data, { ...s, year });
    const cell = row[s.category];
    const reference = row[other];
    return {
      year,
      cell,
      a: ratio(cell, row.TOTAL),
      b: ratio(reference, row.TOTAL),
    };
  });
  const selected = series.find((row) => row.year === s.year)!;
  const values = series.flatMap(({ a, b }) => [a ?? 0, b ?? 0]);
  const low = Math.floor(Math.min(0, ...values) * 10) / 10;
  const high = Math.ceil(Math.max(0.1, ...values) * 10) / 10;
  const ticks = [high, (high + low) / 2, low];
  const step = 900 / series.length;
  const y = (v: number) => (180 * (high - v)) / (high - low);
  const x = (i: number) => step * (i + 0.5);
  const grid = [...new Set([...ticks, 0])]
    .map(
      (t) =>
        `<path d="M0 ${y(t)}H900" stroke="${t === 0 ? "#172f32" : "#bcb9a9"}"/>`,
    )
    .join("");
  const intervals = series
    .map(({ year, a, b }, i) => {
      const band =
        year === s.year
          ? `<rect x="${step * i}" width="${step}" height="180" fill="#efdbab"/>`
          : "";
      if (a === null || b === null) return band;
      return (
        band +
        `<rect x="${x(i) - step * 0.18}" y="${y(Math.max(a, b))}" width="${step * 0.36}" height="${Math.abs(y(a) - y(b))}" opacity=".21" fill="${a > b ? teal : clay}"/>`
      );
    })
    .join("");
  const trace = line<number | null>()
    .defined((value) => value !== null)
    .x((_, i) => x(i))
    .y((value) => y(value!));
  function draw(key: "a" | "b", colour: string, cap: string) {
    const points = series.map((row) => row[key]);
    const path = trace(points) ?? "";
    // Zero-length strokes keep the markers round or square at any aspect ratio.
    const marks = points
      .map((value, i) => (value === null ? "" : `M${x(i)} ${y(value)}h0`))
      .join("");
    return `<g stroke="${colour}" fill="none"><path vector-effect="non-scaling-stroke" stroke-width="2.25" d="${path}"/><path vector-effect="non-scaling-stroke" stroke-width="7" stroke-linecap="${cap}" d="${marks}"/></g>`;
  }
  const plot =
    intervals + grid + draw("b", clay, "square") + draw("a", teal, "round");
  return { series, selected, ticks, other, plot };
}

export function historyPlot(data: Data, s: State, interactive = true) {
  const { series, selected, ticks, other, plot } = comparison(data, s);
  const values = series.map(({ cell }) => cell.t ?? 0);
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values);
  const position = (t: number) => (100 * (t - min)) / (max - min || 1);
  const title = categories[s.category] + " · " + metals[s.metal];
  const scale = Math.max(max, -min);
  const divisor = scale >= 1000000 ? 1000000 : 1;
  const unit = divisor === 1 ? "t" : "Mt";
  const tick = (t: number) =>
    (t / divisor).toLocaleString("en-GB", { maximumSignificantDigits: 3 }) +
    " " +
    unit;
  const denominator =
    s.metal === "all" ? "all metal ores" : metals[s.metal].toLowerCase();
  const summary =
    selected.a === null
      ? "Share unavailable"
      : share(selected.a) + " of the EU footprint for " + denominator;
  const benchmark = categories[other];
  return `<h2 tabindex="-1">${title}</h2><p>${s.year} · <strong>${exact(selected.cell, " tonnes of gross ore")}</strong> · ${summary}${min < 0 ? "<br> Changes in inventories and transactions in valuables can give a final use a negative contribution." : ""}</p>
 <div class="history-key">
 <b>● ${categories[s.category]} · ${share(selected.a)}</b>
 <b>■ ${benchmark} · ${share(selected.b)}</b>
 </div>
 <div class="history-context">Share of the EU footprint each year. The squares track the largest other use in ${data.latestCommonYear}.${interactive ? " Select a year on either chart." : ""}</div>
 <div class="history-scale">
 <div class="axis shares">${ticks.map((v) => `<span>${Math.round(v * 100)}%</span>`).join("")}</div>
 <svg class="shares" viewBox="0 0 900 180" preserveAspectRatio="none" aria-hidden="true">${plot}</svg>
 <b class="tonnage">${categories[s.category]} · gross tonnes</b>
 <div class="axis"><span>${tick(max)}</span><span>${tick((max + min) / 2)}</span><span>${tick(min)}</span></div>
 <div class="annual-ore" role="radiogroup" aria-label="Gross tonnes and shares by year">${series
   .map(({ year, cell, a, b }) => {
     const v = cell.t ?? 0;
     return `<label><input type="radio" name="ore-period" ${interactive ? "" : "disabled "}value="${year}" ${year === s.year ? "checked" : ""} aria-label="${year} · ${exact(cell, " tonnes of gross ore")} · ${share(a)} · ${benchmark} · ${share(b)}"><span class="stem" style="--base:${position(0)}%"><i style="bottom:${Math.min(position(v), position(0))}%;height:${Math.abs(position(v) - position(0))}%"></i>${cell.t === null ? "—" : ""}</span><b>${year}</b></label>`;
   })
   .join("")}</div></div>
 <details><summary>Annual figures in tonnes and shares</summary><table><caption>${title}. The last column shows the share for ${benchmark.toLowerCase()}.</caption><thead><tr><th>Year</th><th>Tonnes</th><th>Share</th><th>Other share</th></tr></thead><tbody>${series.map(({ year, cell, a, b }) => `<tr><th scope="row">${year}</th><td>${exact(cell)}</td><td>${share(a)}</td><td>${share(b)}</td></tr>`).join("")}</tbody></table></details>`;
}
