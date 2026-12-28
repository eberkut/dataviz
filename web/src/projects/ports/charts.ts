import { escapeText } from "../../lib/markup";
import { crossover, type Selection } from "./model";
import { directions, name, readout } from "./view";

export const ink = "#10374a";
export const sea = "#137375";
export const rust = "#b63d26";
const paper = "#faf7ed";

// Preserve proportional widths even when a small port occupies less than one pixel.
const px = (value: number) => Number(value.toFixed(5));

function plot(
  width: number | undefined,
  timeline: boolean,
  low = 0,
  high = 100,
) {
  const height = width && width >= 600 ? 290 : 215;
  const left = width ? 44 : 0;
  const right = (width ?? 1120) - 8;
  const top = timeline ? 25 : 14;
  const bottom = height + 28 - top;
  const y = (rate: number) =>
    px(bottom - ((bottom - top) * (rate - low)) / (high - low));
  const grid = Array.from({ length: 5 }, (_, i) => {
    const rate = low + ((high - low) * i) / 4;
    return `<g transform="translate(0 ${y(rate)})">
      <line x1="${left}" x2="${width ? right : "100%"}" stroke="${ink}" opacity="${rate ? 0.21 : 0.8}"/>
      <text x="${left - 7}" y="4" text-anchor="end">${rate}%</text>
    </g>`;
  }).join("");
  const frame = (marks: string) => {
    const h = height + (timeline ? 55 : 32);
    // With no measured viewport, stretch only the marks. Axis labels stay at 12px.
    if (!width)
      return `<svg class="static-quay" aria-hidden="true" focusable="false" width="100%" height="${h}" fill="${ink}" font-family="monospace" font-size="12">${grid}
      <svg viewBox="0 0 ${right} ${h}" preserveAspectRatio="none">${marks}</svg></svg>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" fill="${ink}" font-family="monospace" font-size="12">${grid}${marks}</svg>`;
  };
  return { left, right, height, top, bottom, y, frame };
}

export function quay(
  { rows, summary, port, peer, state, example }: Selection,
  width?: number,
) {
  if (!summary) return "";
  const { left, right, height, top, bottom, y, frame } = plot(width, false);
  const span = Math.min(right - left, rows.length * 120);
  const suggestion = !port && width ? example : null;
  const [first, second] = suggestion ?? [];
  let firstX = 0;
  let secondX = 0;
  let edge = (left + right - span) / 2;
  const marks = rows
    .map((row) => {
      const size =
        span *
        (state.weight === "pooled"
          ? row.total / summary.total
          : 1 / rows.length);
      const x = edge;
      edge += size;
      // A fixed pixel gutter would exaggerate large ports in the traffic view.
      const inset = size * (state.weight === "pooled" ? 0.02 : 0.065);
      const w = px(size - 2 * inset);
      // Leave both ends of a short band visible behind the overall tick.
      const tick = `M${px(w * 0.12)} ${y(row.overall)}h${px(w * 0.76)}`;
      const high = y(Math.max(row.arriving, row.departing));
      const low = y(Math.min(row.arriving, row.departing));
      if (row === first) firstX = x + size / 2;
      if (row === second) secondX = x + size / 2;
      const selected = row === port || row === peer;
      return `<g data-port="${row.code}" transform="translate(${px(x)} 0)">
      <title>${escapeText(readout(row))}</title>
      <rect class="berth" y="${top}" width="${px(size)}" height="${height}" fill-opacity="${selected || row === first || row === second ? 0.12 : 0}"/>
      <g transform="translate(${px(inset)} 0)">
        ${state.split ? `<rect y="${high}" width="${w}" height="${px(low - high)}" fill="${row.gap > 0 ? sea : "url(#outbound)"}"/>` : ""}
        <path d="${tick}" stroke="${paper}" stroke-width="5"/>
        <path d="${tick}" stroke="${ink}" stroke-width="3"/>
      </g>
      ${selected ? marker(size / 2, row === port) : ""}
    </g>`;
    })
    .join("");

  function marker(x: number, above: boolean, label = "") {
    const start = x < (left + right) / 2;
    const space = (start ? right - x : x - left) - 9;
    const caption =
      label && label.length * 8 <= space
        ? `<text x="${start ? 9 : -9}" y="${above ? -3 : 12}" text-anchor="${start ? "start" : "end"}" font-weight="bold">${escapeText(label)}</text>`
        : "";
    return `<g transform="translate(${px(x)} ${above ? top : bottom})">${caption}<path transform="scale(1 ${above ? -1 : 1})" d="M0 0l-5 9h10Z"/></g>`;
  }

  // At traffic scale two small ports can occupy the same pixel.
  let pins = "";
  if (suggestion) {
    const [a, b] = suggestion.map(name);
    pins =
      Math.abs(firstX - secondX) < 1
        ? marker((firstX + secondX) / 2, true, a + " / " + b)
        : marker(firstX, true, a) + marker(secondX, false, b);
  }
  return frame(`<defs><pattern id="outbound" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
    <rect width="6" height="6" fill="${rust}"/><path d="M0 0V6" stroke="${paper}" stroke-width="2" opacity=".55"/>
  </pattern></defs>${marks}${suggestion ? `<g data-example="">${pins}</g>` : pins}`);
}

export function tide(selection: Selection, width = 1120) {
  const { history, historyLow, historyPeak, panelSize, state } = selection;
  if (!panelSize) return "";
  // Retain one scale across both weighting schemes for a given panel.
  const low = Math.min(80, Math.floor(historyLow / 10) * 10);
  const high = Math.min(
    100,
    low + Math.max(20, Math.ceil((historyPeak - low) / 20) * 20),
  );
  const { left, right, height, bottom, y, frame } = plot(
    width,
    true,
    low,
    high,
  );
  const step = (right - left) / history.length;
  const x = (i: number) => px(left + (i + 0.5) * step);
  const series = (side: "arriving" | "departing") =>
    history.map(({ summary }, i) => `${x(i)},${y(summary![side])}`);
  const arrivals = series("arriving");
  const departures = series("departing");
  const crossing = crossover(selection);
  const focus = history.findIndex((item) => item.year === state.year);
  const marks = history
    .map(({ year, summary }, i) => {
      const { arriving, departing } = summary!;
      const pair = directions(summary!);
      const label = (
        rate: number,
        text: string,
        above: boolean,
        colour: string,
      ) =>
        `<text fill="${colour}" text-anchor="middle" y="${px(y(rate) + (above ? -11 : 20))}" font-weight="bold" stroke="${paper}" stroke-width="4" paint-order="stroke">${escapeText(text)}</text>`;
      return `<g data-year="${year}" transform="translate(${x(i)} 0)">
      <title>${year} · ${escapeText(pair.arriving)} arriving · ${escapeText(pair.departing)} departing</title>
      <path class="guide" d="M0 0V${bottom + 24}" stroke="${ink}" opacity="0"/>
      ${
        year === crossing
          ? `<path d="M0 0V${bottom + 22}" stroke="${rust}" stroke-dasharray="2 4" opacity=".8"/>
        <path d="M0 ${bottom + 22}l4 4-4 4-4-4Z" fill="${rust}"/>`
          : ""
      }
      <circle cy="${y(arriving)}" r="5" fill="${sea}" stroke="${paper}" stroke-width="1.5"/>
      <rect x="-4" y="${y(departing) - 4}" width="8" height="8" fill="${rust}" stroke="${paper}" stroke-width="1.5"/>
      ${step >= 70 ? label(arriving, pair.arriving, arriving >= departing, sea) + label(departing, pair.departing, departing > arriving, rust) : ""}
      <text y="${bottom + 43}" text-anchor="middle" font-weight="${i === focus ? 700 : 400}">${step < 40 ? "’" + String(year).slice(-2) : year}</text>
      <rect class="berth" x="${-step / 2}" y="0" width="${step}" height="${height + 54}" fill-opacity="0"/>
    </g>`;
    })
    .join("");
  return frame(`
    <rect x="${x(focus) - step / 2}" y="0" width="${step}" height="${height + 54}" fill-opacity=".08"/>
    <polygon points="${arrivals.join(" ")} ${departures.toReversed().join(" ")}" fill="${sea}" fill-opacity=".14"/>
    <g fill="none" stroke-width="2.5">
      <polyline stroke="${sea}" points="${arrivals.join(" ")}"/>
      <polyline stroke="${rust}" stroke-dasharray="7 4" points="${departures.join(" ")}"/>
    </g>${marks}`);
}
