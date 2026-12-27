import { escapeText as escape } from "../../../lib/markup";
import { experimentLink } from "../links";
import type { Data, Experiment } from "../types";
import {
  compare,
  examples,
  normalize,
  number,
  shell,
  tapes,
  volume,
  widthMm,
  type Comparison,
  type Tape,
} from "./model";
import { cutaway, print } from "./drawing";
import "./film.css";

function selection(data: Data, params: URLSearchParams) {
  const available = tapes(data);
  const selected = (key: string) =>
    available.find((t) => t.id === params.get(key))!;
  return compare(selected("first"), selected("second"));
}

function controls(data: Data) {
  const options = tapes(data)
    .map((t) => `<option value="${escape(t.id)}">${escape(t.name)}</option>`)
    .join("");
  return `<div class="film-presets">${examples.map(([label]) => `<button type="button">${label}</button>`).join("")}</div>
    <div class="film-pair">${["First", "Second"].map((side) => `<select aria-label="${side} cartridge">${options}</select>`).join("")}</div>`;
}

function body(c: Comparison) {
  const { first, second } = c;
  const pair = [first, second];
  const columns = (draw: (t: Tape, i: number) => string) =>
    `<div class="film-pair">${pair.map((t, i) => `<div>${draw(t, i)}</div>`).join("")}</div>`;
  const scan = experimentLink(
    "scan",
    new URLSearchParams({ mode: "full", first: first.id, second: second.id }),
  );
  const shorter = Math.min(first.length, second.length);
  const aramid = pair.some((t) => t.id === "lto10pa");
  return `
    ${columns((t, i) => `<div class="film-art">${cutaway(t, i)}</div><p class="film-edge"><span class="film-label">${escape(t.name)} </span><strong>${t.thickness.toFixed(1)} µm</strong> thick</p>`)}
    <p class="film-caption">Same ${shell} shell. The reels are schematic. Each small tick in the magnified edge marks 0.5 µm.</p>
    <h2>Unspooled length <span>0 – 1,400 m</span></h2>
    <div class="film-lengths">${pair
      .map(
        (t) => `<div>
      <span>${escape(t.name)} <b>${number(t.length)} m</b></span>
      <div class="film-scale" aria-hidden="true"><div style="width:${(100 * t.length) / 1400}%"><i style="width:${(100 * (t.length - shorter)) / t.length}%"></i></div></div>
    </div>`,
      )
      .join("")}</div>
    <h2>Native capacity <span>0 – 40 TB</span></h2>
    ${columns(
      (
        t,
      ) => `<p class="film-value"><span class="film-label">${escape(t.name)} </span>${number(t.gb / 1000)} <small>TB</small></p>
      <div class="film-scale" aria-hidden="true"><div style="width:${(100 * t.gb) / 40000}%"></div></div>`,
    )}
    <h2>Data tracks <span>Schematic · equal bands</span></h2>
    ${columns(
      (
        t,
      ) => `<p class="film-value"><span class="film-label">${escape(t.name)} </span>${number(t.tracks)} <small>tracks</small></p>
      <div class="film-band" aria-hidden="true" style="--pitch:${40000 / t.tracks}px"></div>`,
    )}
    <div class="film-explain">
      <p>${escape(c.density)} Track count alone cannot predict capacity.</p>
      ${c.estimate ? `<p><b>What if only length changed?</b> ${escape(c.estimate)} This hypothetical estimate holds the average bytes per metre constant.</p>` : ""}
      <p>${aramid ? "Aramid film helps fit more tape into the PA cartridge. " : ""}Multiplying length by thickness and the common ${widthMm} mm width gives about <b>${number(volume(first))} and ${number(volume(second))} cm³</b> of solid tape. These estimates use nominal dimensions and omit gaps between windings.</p>
      <p><b>Calculated full read.</b> ${escape(c.read)} This assumes continuous reading at the specified rates. <a href="${escape(scan)}">Compare full reads</a></p>
      <p>Native capacity excludes compression. Formatting and application overhead can reduce the space available. The bands illustrate relative track density across the tape. They do not measure bit spacing along it.</p>
    </div>
    <details><summary>Compare the specifications</summary>
      <table><caption>Specified media and drive rates</caption>
        <thead><tr><th scope="col">Cartridge</th>${pair.map((t) => `<th scope="col">${escape(t.name)}</th>`).join("")}</tr></thead>
        <tbody>${(
          [
            ["Thickness", "thickness", "µm"],
            ["Length", "length", "m"],
            ["Native capacity", "gb", "GB"],
            ["Data tracks", "tracks", ""],
            ["Read rate", "rate", "MB/s"],
          ] as const
        )
          .map(
            ([label, key, unit]) =>
              `<tr><th scope="row">${label}</th>${pair.map((t) => `<td>${number(t[key])} ${unit}</td>`).join("")}</tr>`,
          )
          .join("")}</tbody>
      </table>
    </details>`;
}

const experiment: Experiment = {
  normalize,
  initial(data) {
    const c = selection(data, normalize(new URLSearchParams(), data));
    return `<section class="film"><div class="film-controls" hidden>${controls(data)}</div>
      <p class="film-answer" aria-live="polite" aria-atomic="true">${escape(c.summary)}</p>
      <div class="film-results">${body(c)}</div></section>`;
  },
  mount(root, data, commit) {
    const panel = root.querySelector<HTMLElement>(".film-controls")!;
    panel.hidden = false;
    const [left, right] = panel.querySelectorAll("select");
    const buttons = panel.querySelectorAll("button");
    const result = root.querySelector<HTMLElement>(".film-results")!;
    let state: Comparison;
    function restore(params: URLSearchParams) {
      state = selection(data, params);
      left.value = state.first.id;
      right.value = state.second.id;
      buttons.forEach((button, i) => {
        const [, a, b] = examples[i];
        button.setAttribute(
          "aria-pressed",
          String(a === left.value && b === right.value),
        );
      });
      document.getElementById("question")!.textContent = state.title;
      root.querySelector(".film-answer")!.textContent = state.summary;
      const open = result.querySelector("details")!.open;
      result.innerHTML = body(state);
      result.querySelector("details")!.open = open;
    }
    function choose(first: string, second: string) {
      const params = new URLSearchParams({ first, second });
      restore(params);
      commit(params);
    }
    buttons.forEach((button, i) => {
      const [, first, second] = examples[i];
      button.onclick = () => choose(first, second);
    });
    left.onchange = right.onchange = () => choose(left.value, right.value);
    return { restore, print: () => print(state) };
  },
};
export default experiment;
