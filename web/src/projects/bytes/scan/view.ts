import { escapeText as escape } from "../../../lib/markup";
import { capacity, families, modes, seconds, type Comparison } from "./model";
import type { Print } from "../types";

const assumptions =
  "One device at its maximum specified speed, starting at the first byte. No loading, positioning, compression or swaps.";
export const controls = `<div class="scan-tools" hidden>
<select aria-label="Device family">${Object.entries(families)
  .map(([id, [label]]) => `<option value="${id}">${label}</option>`)
  .join("")}</select>
<div role="group" aria-label="Read mode">${Object.entries(modes)
  .map(
    ([id, label]) =>
      `<button type="button" data-mode="${id}">${label}</button>`,
  )
  .join("")}</div>
<div data-control="time"><input type="range" min="1" max="1920" aria-label="Time in minutes"><span></span><button type="button" data-minutes="60">1 h</button><button type="button" data-minutes="1440">24 h</button></div>
<div data-control="job" hidden><input type="range" min="1" max="400" aria-label="Job size in GB"><span></span><button type="button" data-gb="100">100 GB</button><button type="button" data-gb="400">400 GB</button></div></div>`;

export function table({ left, right, rows, mode, family, title }: Comparison) {
  const [name, note] = families[family];
  const header = (axis: typeof left) =>
    `<th scope="col">${axis.label}<span aria-hidden="true"><span>0</span>${axis.format(axis.max)}</span></th>`;
  const cell = (value: number, axis: typeof left) =>
    `<td><div><span aria-hidden="true"><i style="width:${(100 * value) / axis.max}%"></i></span>${escape(axis.format(value))}</div></td>`;
  return `<table class="scan-results" data-read="${mode}" aria-label="${name}. ${title}">
 <thead><tr><th scope="col">Model${mode === "full" ? "" : "<small>Capacity</small>"}</th>${header(left)}${header(right)}</tr></thead>
 <tbody>${rows.map((r) => `<tr class="${r.selected ? "scan-selected" : ""}"><th scope="row">${escape(r.name)}${mode === "full" ? "" : `<small>${capacity(r.gb)}</small>`}</th>${r.result ? cell(r.result.left, left) + cell(r.result.right, right) : '<td colspan="2">Too small</td>'}</tr>`).join("")}</tbody></table>
 <p>${assumptions} ${note} ${mode === "full" ? "" : "Share read is the fraction of native capacity covered."}</p>`;
}
export function specifications({ family, rows }: Comparison) {
  return `<table aria-label="${families[family][0]} specifications"><thead><tr><th scope="col">Model</th><th scope="col">GB</th><th scope="col">MB/s</th><th scope="col">Full read</th></tr></thead>
 <tbody>${rows.map((r) => `<tr><th scope="row">${escape(r.name)}</th><td>${r.gb}</td><td>${r.rate}</td><td>${seconds(r.fullSeconds)}</td></tr>`).join("")}</tbody></table>`;
}
export function initial(view: Comparison) {
  return `<div class="scan">${controls}<p class="scan-answer" role="status">${escape(view.summary)}</p>
 <div class="scan-body">${table(view)}</div>
 <details><summary>Device specifications</summary><div>${specifications(view)}</div>
 Full read in seconds = 1,000 × capacity in GB ÷ speed in MB/s. All units are decimal.</details></div>`;
}
export function printView({
  family,
  mode,
  title,
  summary,
  rows,
  left,
  right,
}: Comparison): Print {
  const white = "#eff5f0",
    cyan = "#66e6d9",
    amber = "#ffb656",
    grey = "#a9bcc1";
  const label = (x: number, y: number, text: string, color = white) =>
    `<text x="${x}" y="${y}" font-family="sans-serif" font-size="20" fill="${color}">${escape(text)}</text>`;
  const bar = (
    x: number,
    y: number,
    value: number,
    axis: typeof left,
    color: string,
  ) =>
    `<rect x="${x}" y="${y - 14}" width="238" height="14" fill="#26353b" stroke="#71888e"/><rect x="${x}" y="${y - 14}" width="${(238 * value) / axis.max}" height="14" fill="${color}"/>${label(x + 254, y, axis.format(value), color)}`;
  const heading =
    label(8, 28, "Model", grey) +
    label(145, 28, mode === "full" ? "MB/s" : "Capacity", grey) +
    label(272, 28, left.label, grey) +
    label(686, 28, right.label, grey);
  const graphic =
    heading +
    rows
      .map((r, i) => {
        const y = 72 + 46 * i;
        const name =
          label(8, y, r.name, r.selected ? cyan : white) +
          label(
            145,
            y,
            mode === "full" ? String(r.rate) : capacity(r.gb),
            grey,
          );
        return (
          name +
          (r.result
            ? bar(272, y, r.result.left, left, mode === "job" ? amber : cyan) +
              bar(
                686,
                y,
                r.result.right,
                right,
                mode === "full" ? amber : white,
              )
            : label(272, y, "Too small", amber))
        );
      })
      .join("");
  return {
    title,
    subtitle: families[family][0] + " · Calculated",
    graphic,
    height: 50 + 46 * rows.length,
    notes: [
      summary,
      assumptions,
      families[family][1],
      "Source · " +
        { lto: "IBM and Fujifilm", ibm: "IBM", hdd: "Seagate", ssd: "Samsung" }[
          family
        ] +
        " device specifications. Decimal capacities.",
    ],
  };
}
