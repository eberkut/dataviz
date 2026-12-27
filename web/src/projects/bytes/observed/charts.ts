import { escapeText } from "../../../lib/markup";
import type { Observation, Print } from "../types";
import {
  compare,
  count,
  dates,
  leads,
  name,
  overview,
  rtt,
  shortfall,
  speed,
  type Panel,
  type Places,
  type State,
} from "./model";

const ink = "#eff5f0",
  muted = "#b5c5c8",
  grid = "#3b4e56",
  paper = "#11181c";
const colors = ["#66e6d9", "#ffb656"];
const px = (n: number) => Number(n.toFixed(2));
const line = (
  x: number,
  y: number,
  u: number,
  v: number,
  stroke = grid,
  attrs = "",
) =>
  `<line x1="${px(x)}" y1="${px(y)}" x2="${px(u)}" y2="${px(v)}" stroke="${stroke}" ${attrs}/>`;
const label = (
  x: number,
  y: number,
  text: string | number,
  anchor = "start",
  fill = muted,
  extra = "",
) =>
  `<text x="${px(x)}" y="${px(y)}" text-anchor="${anchor}" fill="${fill}" ${extra}>${escapeText(String(text))}</text>`;
function mark(x: number, y: number, j: number, r: number) {
  return j
    ? `<path d="M${px(x)} ${px(y - r)}l${r} ${r} -${r} ${r} -${r} -${r}Z"/>`
    : `<circle cx="${px(x)}" cy="${px(y)}" r="${r}"/>`;
}
function frame(w: number, h: number, body: string) {
  return `<svg aria-hidden="true" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="monospace" font-size="12">${body}</svg>`;
}
type Point = [number, number];
function path(points: Point[], j: number, attrs = "") {
  const vertices = points.map(([x, y]) => px(x) + "," + px(y)).join(" ");
  return `<polyline points="${vertices}" fill="none" stroke="${colors[j]}" stroke-width="1.8" stroke-linejoin="round" ${attrs}/>`;
}
export const scales = (panel: Panel) =>
  panel.floor === 1000
    ? "Both scales are logarithmic."
    : "RTT uses a log scale.";

export function scatter(panel: Panel, state: State, w: number) {
  const small = w < 470,
    h = small ? 300 : 344;
  const left = 34,
    right = w - 17,
    top = 35,
    bottom = h - 55;
  // Fixed across the twelve months. The 1,000-test panel reaches 916 Mbps.
  const wide = panel.floor === 1000;
  const x = (v: number) =>
    left + (right - left) * (wide ? Math.log(v) / Math.log(1000) : v / 180);
  const y = (v: number) =>
    top +
    ((bottom - top) * Math.log(v / (wide ? 3 : 4))) / Math.log(wide ? 120 : 55);
  const point = (row: Observation): Point => [
    x(row[1] / 1e6),
    y(row[2] / 1000),
  ];
  const ticks = wide
    ? [1, 3, 10, 30, 100, 300, 1000]
    : small
      ? [0, 30, 60, 90, 120, 150, 180]
      : [0, 20, 40, 60, 80, 100, 120, 140, 160, 180];
  let body =
    label(left, 15, "↑ Shorter round trip · ms", "start", ink) +
    label(right, h - 7, "Faster downloads · Mbps →", "end", ink);
  for (const n of ticks)
    body +=
      line(x(n), top, x(n), bottom) + label(x(n), bottom + 18, n, "middle");
  for (const n of [5, 10, 20, 40, 80, 160, ...(wide ? [320] : [])])
    body += line(left, y(n), right, y(n)) + label(left - 6, y(n) + 4, n, "end");
  if (!wide)
    for (let n = 5; n < 180; n += 5)
      body += line(x(n), bottom, x(n), bottom - (n % 10 ? 3 : 6), muted);
  for (const c of panel.codes) {
    const row = panel.rows[c][state.month],
      [u, v] = point(row);
    body += `<circle data-dot="${c}" cx="${px(u)}" cy="${px(v)}" r="${small ? 3.5 : 4.5}" stroke="${paper}" fill="${muted}"><title>${escapeText(name(c))} · ${speed(row)} Mbps · ${rtt(row)} ms</title></circle>`;
  }
  const pair = [state.pin, state.peer];
  const selected = pair.map((c) => panel.rows[c]?.map(point));
  body += '<g pointer-events="none">';
  selected.forEach((points, j) => {
    if (!points) return;
    const [u, v] = points[state.month];
    body += `<path d="M${left} ${px(v)}H${px(u)}V${bottom}" fill="none" stroke="${colors[j]}" stroke-dasharray="2 4"/>`;
    body +=
      path(points, j) +
      `<g stroke="${colors[j]}" fill="none">${points.map(([xx, yy]) => mark(xx, yy, j, 2.4)).join("")}</g>`;
  });
  selected.forEach((points, j) => {
    if (!points) return;
    const [u, v] = points[state.month],
      other = selected[1 - j]?.[state.month];
    const side =
      u < left + 50 ? 1 : u > right - 50 || (other && u < other[0]) ? -1 : 1;
    // At the plot edges both codes may need the same side. Separate them
    // vertically, using selection order to break a tie in round-trip times.
    const below = other && (j ? v >= other[1] : v > other[1]);
    const xx = u + side * 20,
      yy = below ? Math.min(bottom - 3, v + 24) : Math.max(top, v - 24);
    body += `<g fill="${colors[j]}" stroke="${paper}" stroke-width="2">${mark(u, v, j, 7)}</g>`;
    body +=
      line(u + side * 5, v, xx, yy, colors[j]) +
      label(
        xx + side * 3,
        yy + 4,
        pair[j],
        side > 0 ? "start" : "end",
        colors[j],
        `font-size="15" font-weight="bold" paint-order="stroke" stroke="${paper}" stroke-width="4"`,
      );
  });
  return frame(w, h, body + "</g>");
}
type Comparison = NonNullable<ReturnType<typeof compare>>;
export function strips(pair: Comparison, state: State, w: number) {
  const small = w < 470,
    h = small ? 300 : 344;
  const left = 43,
    step = (w - left) / 12,
    x = (i: number) => left + step * (i + 0.5);
  const m = state.month;
  let body = `<rect x="${px(x(m) - step / 2)}" y="21" width="${px(step)}" height="${h - 21}" fill="${ink}" opacity=".085"/>`;
  for (const k of [1, 2]) {
    const top = k === 1 ? 38 : h / 2 + 34,
      bottom = k === 1 ? h / 2 - 24 : h - 25;
    const values = [pair.a, pair.b].map((year) =>
      year.map((r) => r[k] / (k === 1 ? 1e6 : 1000)),
    );
    const min = Math.min(...values.flat()),
      max = Math.max(...values.flat());
    const unit = Math.pow(
      10,
      Math.floor(Math.log10(Math.max(max - min, 0.001) / 3)),
    );
    const delta = [1, 2, 2.5, 5, 10]
      .map((n) => n * unit)
      .find((v) => v >= (max - min) / 3)!;
    const lo = Math.floor(min / delta) * delta,
      hi = Math.max(lo + delta, Math.ceil(max / delta) * delta);
    const y = (v: number) =>
      top + ((bottom - top) * (k === 1 ? hi - v : v - lo)) / (hi - lo);
    const lead = leads(pair.a[m], pair.b[m])[k - 1];
    body += label(
      0,
      top - 23,
      k === 1 ? "↑ Faster downloads · Mbps" : "↑ Shorter round trip · ms",
      "start",
      ink,
    );
    body += label(
      w - 1,
      top - 23,
      dates[m].slice(0, 3) +
        " · " +
        (lead > 0 ? state.pin : lead < 0 ? state.peer : "Tie"),
      "end",
      ink,
      'font-weight="bold"',
    );
    for (let n = lo; n <= hi + delta * 0.01; n += delta)
      body +=
        line(left, y(n), w, y(n)) +
        label(left - 6, y(n) + 4, +n.toFixed(4), "end");
    const points = values.map((list) =>
      list.map((v, i): Point => [x(i), y(v)]),
    );
    points[0].forEach(([u, v], i) => {
      const q = points[1][i][1],
        j = v < q ? 0 : 1;
      body +=
        line(
          u,
          v,
          u,
          q,
          colors[j],
          `opacity=".18" stroke-width="${px(step * 0.45)}"`,
        ) + line(u, v, u, q, colors[j], j ? 'stroke-dasharray="2 2"' : "");
    });
    points.forEach((series, j) => {
      body += path(series, j, j ? 'stroke-dasharray="5 3"' : "");
      body += `<g fill="${colors[j]}" stroke="${paper}" stroke-width="1.3">${series.map(([u, v], i) => mark(u, v, j, i === m ? 6.5 : small ? 3.6 : 5)).join("")}</g>`;
    });
  }
  dates.forEach((date, i) => {
    body += label(
      x(i),
      h - 7,
      date.slice(0, small ? 1 : 3),
      "middle",
      i === m ? ink : muted,
    );
    body += `<rect data-month="${i}" x="${px(x(i) - step / 2)}" width="${px(step)}" height="${h}" fill="transparent"><title>${date}</title></rect>`;
  });
  return frame(w, h, body);
}

export const source =
  "M-Lab Monthly Stats · Download tests by country or territory, November 2025 to October 2026.";
export const caution =
  "Download speed and minimum round-trip time (RTT) are separate medians across tests. They describe no single connection. Participation, devices, routes and servers vary.";
export function print(places: Places, panel: Panel, state: State): Print {
  const pair = compare(panel, state);
  const title = "Do faster downloads mean shorter waits?";
  const subtitle =
    [state.pin, state.peer].map((c) => name(c) + " (" + c + ")").join(" and ") +
    " · " +
    dates[state.month];
  let graphic: string, height: number;
  const notes = [overview(panel), source, caution];
  if (pair) {
    const rows = [pair.a, pair.b].map((year, j) => {
      const row = year[state.month];
      return label(
        0,
        35 + j * 35,
        [state.pin, state.peer][j] +
          (j ? " dashed" : " solid") +
          "    " +
          speed(row, pair.digits) +
          " Mbps    " +
          rtt(row) +
          " ms minimum RTT    " +
          count(row[0]) +
          " tests",
        "start",
        colors[j],
      );
    });
    graphic = `<g font-family="monospace" font-size="21">${rows.join("")}${label(0, 112, panel.codes.length + " places · " + scales(panel))}${label(563, 112, "Monthly medians")}</g>
  <g transform="translate(0 128)">${scatter(panel, state, 515)}</g><g transform="translate(563 128)">${strips(pair, state, 515)}</g>`;
    height = 486;
    notes.unshift(pair.label + ". " + pair.answer);
  } else {
    notes.unshift(shortfall(places, state));
    graphic = scatter(panel, state, 1070);
    height = 350;
  }
  return { title, subtitle, graphic, height, notes };
}
