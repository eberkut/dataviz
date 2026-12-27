import { number, time, type Result } from "./model";
import type { Print } from "../types";
const ink = "#eff5f0",
  muted = "#b3c5ca",
  teal = "#66e6d9",
  amber = "#ffb656",
  paper = "#11181c",
  grid = "#41555a";
function label(
  x: number,
  y: number,
  text: string,
  size: number,
  color = muted,
  anchor = "start",
) {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}">${text}</text>`;
}
function line(
  x: number,
  y: number,
  end: number,
  bottom: number,
  color = grid,
  stroke = 1,
  dash = "",
) {
  return `<path d="M${x} ${y}L${end} ${bottom}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-dasharray="${dash || "none"}"/>`;
}
function extent(max: number) {
  const step = 10 ** Math.floor(Math.log10(max / 4));
  return (
    4 *
    step *
    [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * step * 4 >= max)!
  );
}
export function ribbons(result: Result, width: number, print = false) {
  const { rows, requests } = result;
  const phone = width < 530;
  const pad = 6,
    axis = width - pad * 2,
    span = extent(Math.max(...rows.map((r) => r.total))),
    scale = axis / span;
  const ticks = phone ? 4 : 8,
    spacing = print ? 175 : 145,
    height = spacing * 2 + 40;
  const dense =
    requests > 150 || rows.some((r) => (r.total * scale) / requests < 5);
  const cuts = dense ? 1 : requests;
  const small = print ? 19 : phone ? 11 : 14;
  let graphic = `<defs><pattern id="pause" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><rect width="7" height="7" fill="#382e21"/><path d="M0 0V7" stroke-width="3" stroke="${amber}"/></pattern></defs>`;
  for (let i = 0; i <= ticks; i++) {
    const x = pad + (axis * i) / ticks;
    graphic +=
      line(x, 42, x, height - 35, grid, 1, "2 5") +
      label(
        x,
        height - 10,
        time((span * i) / ticks),
        small,
        muted,
        i === 0 ? "start" : i === ticks ? "end" : "middle",
      );
  }
  for (const [i, r] of rows.entries()) {
    const y = (print ? 68 : 50) + spacing * i,
      end = pad + scale * r.total;
    const slot = (scale * r.total) / cuts,
      wait = (scale * r.waiting) / cuts;
    graphic +=
      label(pad, y - 25, "Link " + r.name, print ? 24 : 16, ink) +
      label(
        pad + (print ? 86 : 56),
        y - 25,
        number(r.rate) + " Mbps · " + r.wait + " ms",
        small,
      ) +
      label(
        pad + axis,
        y - 25,
        time(r.total),
        phone ? 15 : print ? 26 : 21,
        ink,
        "end",
      );
    graphic += `<rect x="${pad}" y="${y}" width="${axis}" height="44" fill="#192429"/>`;
    for (let j = 0; j < cuts; j++) {
      const x = pad + j * slot;
      graphic += `<rect x="${x}" y="${y}" width="${wait}" height="44" fill="url(#pause)"/><rect x="${x + wait}" y="${y}" width="${slot - wait}" height="44" fill="${teal}"/>`;
      if (j) graphic += line(x, y - 3, x, y + 47, paper, 1.2);
    }
    if (cuts > 1 && wait > 3)
      graphic += line(end - wait, y - 6, end - wait, y + 50, ink, 1, "3 3");
    graphic +=
      line(end, y - 8, end, y + 51, ink, 2) +
      `<path d="M${end - 5} ${y - 12}h10l-5 7Z" fill="${ink}"/>`;
    graphic +=
      label(pad, y + 72, time(r.waiting) + " waiting", small, amber) +
      label(pad + axis, y + 72, time(r.moving) + " moving", small, teal, "end");
  }
  const note = dense
    ? "The intervals are too narrow to separate. Each bar groups the waits, then the transfers."
    : "Each striped interval is one round trip. Each solid block carries part of the file." +
      (cuts > 1 && rows.some((r) => r.wait * scale > 3)
        ? " Dashed ticks mark the finish with one fewer request."
        : "");
  return { graphic, height, note };
}
export function curves({ rows, requests, cross }: Result, width: number) {
  const left = width < 520 ? 56 : 72,
    right = width - 24,
    base = 188;
  const limit = Math.min(
    1000,
    Math.max(
      20,
      Math.ceil(requests / 8) * 10,
      cross >= 1 && cross <= 1000 ? Math.ceil(cross * 1.1) : 0,
    ),
  );
  const high = extent(Math.max(...rows.map((r) => r.moving + limit * r.wait)));
  const x = (n: number) => left + ((n - 1) / (limit - 1)) * (right - left);
  const y = (ms: number) => base - (ms / high) * (base - 28);
  let graphic = "";
  for (let i = 0; i <= 4; i++) {
    const tick = (i * high) / 4,
      k = Math.max(1, Math.round((limit * i) / 4));
    graphic +=
      line(left, y(tick), right, y(tick)) +
      label(left - 6, y(tick) + 4, time(tick), 11, muted, "end") +
      label(x(k), base + 20, number(k), 12, muted, "middle");
  }
  const cursor = x(requests);
  graphic +=
    line(cursor, 26, cursor, base, ink, 1, "2 4") +
    label(cursor, 16, number(requests) + "×", 14, ink, "middle");
  for (const [i, r] of rows.entries()) {
    const color = i ? "#b8b2ff" : ink;
    graphic += line(
      left,
      y(r.moving + r.wait),
      right,
      y(r.moving + limit * r.wait),
      color,
      3,
      i ? "9 4" : "",
    );
    const cy = y(r.total);
    graphic += i
      ? `<path d="M${cursor} ${cy - 7}l7 7-7 7-7-7Z" fill="${paper}" stroke="${color}" stroke-width="2"/>`
      : `<circle cx="${cursor}" cy="${cy}" r="5" fill="${ink}"/>`;
  }
  return {
    graphic:
      graphic + label((left + right) / 2, 233, "Requests", 13, ink, "middle"),
    height: 240,
  };
}
export function printModel(result: Result): Print {
  const { graphic, height, note } = ribbons(result, 1080, true);
  return {
    title: result.outcome,
    subtitle:
      number(result.mb) +
      " MB · " +
      number(result.requests) +
      " sequential " +
      (result.requests === 1 ? "request" : "requests") +
      " · same total payload",
    graphic,
    height,
    notes: [
      result.threshold,
      note,
      "Model · Each request waits for the previous reply. One round trip per request.",
      "Time in ms = 8,000 × MB / Mbps + requests × round trip in ms. Established connections.",
    ],
  };
}
