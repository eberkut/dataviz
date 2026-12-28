import { escapeText } from "../../../lib/markup";
import { experimentLink } from "../links";
import type { Data, Experiment } from "../types";
import { chart, mechanism, printRace } from "./graphic";
import {
  cartridges,
  delivered,
  describe,
  devices,
  divisions,
  maxFile,
  maxLink,
  minFile,
  number,
  opening,
  parameters,
  race,
  selection,
  size,
  starts,
  time,
  type Result,
  type Selection,
} from "./model";
import "./race.css";

const presets = [1000, 2500, 10000, "uncapped"] as const;
const startNames = {
  "load-position": "Load + position",
  load: "Load at first record",
  position: "Position only",
  positioned: "Already positioned",
};

function readout(r: Result) {
  return r.rows
    .map(({ name, wait, finish, sent, speed, limit, status }, i) => {
      const amount = delivered(sent, r.state.mb);
      return `<div class="race-source">
      <div>${mechanism(i === 1)}
      <div class="race-progress" role="progressbar" aria-label="${name} file progress" aria-valuenow="${sent}" aria-valuemax="${r.state.mb}" aria-valuetext="${amount} of ${size(r.state.mb)}"><div style="width:${(100 * sent) / r.state.mb}%"></div></div>
      <div class="race-count"><span>${amount} read</span> · ${status}</div></div>
      <div><div class="race-time"><b>${name}</b> <strong>${time(finish, r.near)}</strong></div>
      <small>${wait} s wait · ${number(speed, 3)} MB/s<br>${limit} limit</small></div>
    </div>`;
    })
    .join("");
}

function plot(r: Result, width: number, base?: number, elapsed?: number) {
  const { graphic, height, scale } = chart(r, width, base, elapsed);
  const summary = describe(r);
  return `<svg role="img" aria-label="File delivered over elapsed seconds. ${summary.reason} ${summary.crossing}" data-scale="${scale}" viewBox="0 0 ${width} ${height}">${graphic}</svg>`;
}

function initial(data: Data) {
  const r = race(data, opening);
  const { title, reason, crossing, speed } = describe(r);
  const { disk, tape, waits } = devices(data, opening.cartridge);
  const pa = devices(data, "lto10pa").tape;
  return `<div class="race">
 <fieldset disabled class="race-settings">
  <legend>File and link for both trials</legend>
  <div><label for="race-size">File · <span id="race-gb">${size(opening.mb)}</span></label>
   <input type="range" id="race-size" min="0" max="3000" value="2000" aria-valuetext="${size(opening.mb)}">
   <label><input id="race-file" aria-label="File size in MB" required type="number" inputmode="numeric" min="${minFile}" max="${maxFile}" value="${opening.mb}"> MB</label></div>
  <div><label><input id="race-link" aria-label="Link speed in Mbps" type="number" inputmode="numeric" min="1" max="${maxLink}" value="${opening.mbps}"> Mbps</label>
   <span class="race-unit" aria-hidden="true">Gbps</span>
   ${presets.map((n) => `<button type="button" data-link="${n}" aria-pressed="${n === opening.mbps}" aria-label="${n === "uncapped" ? "No cap" : n / 1000 + " Gbps"}">${n === "uncapped" ? "No cap" : n / 1000 + "<span> Gbps</span>"}</button>`).join("")}</div>
 </fieldset>
 <div class="race-answer" id="race-result" role="status" tabindex="-1"><h2>${title}</h2><p>${reason}</p></div>
 <div class="race-stage">
  <div class="race-sources">${readout(r)}</div>
  <div><div class="race-plot">${plot(r, 675)}${plot(r, 350)}</div>
  <p class="race-help">Drag the file target ↕ · Axes fit each file</p></div>
 </div>
 <fieldset disabled class="race-clock">
  <legend>File progress on a shared simulated clock</legend>
  <label for="race-clock">Simulated clock</label><span id="race-now">${time(r.now)}</span>
  <input id="race-clock" type="range" min="0" max="${divisions}" value="${Math.round((r.now / r.last) * divisions)}" aria-valuetext="${time(r.now)}">
  <button type="button" id="race-first" aria-pressed="true">First finish</button>
  <button type="button" id="race-end" aria-pressed="false">Both done</button>
 </fieldset>
 <fieldset disabled class="race-states"><legend>Starting conditions</legend>
  <label>Hard drive<select id="race-disk"><option value="ready">Ready</option><option value="standby">Standby · ${disk.standby} s</option></select></label>
  <label>LTO-10 cartridge<select id="race-cartridge">${cartridges
    .map((id) => {
      const d = devices(data, id).tape;
      return `<option value="${id}">${d.gb / 1000} TB · ${escapeText(d.name.replace("LTO-10 ", ""))}</option>`;
    })
    .join("")}</select></label>
  <label>Tape at the start<select id="race-tape">${starts.map((id) => `<option value="${id}">${startNames[id]} · ${waits[id]} s</option>`).join("")}</select></label>
 </fieldset>
 <div class="race-facts">
  <a class="local-result" href="#race-result"><span>${title}</span> <b>See race ↑</b></a>
  <div><h3>Where do they draw level?</h3><p id="race-cross">${crossing}</p>
   <button type="button" id="race-target" hidden></button></div>
  <div><h3>How fast a link does tape need?</h3><p id="race-speed">${speed}</p>
   <button type="button" id="race-below" hidden></button> <button type="button" id="race-above" hidden></button></div>
 </div>
 <details><summary>How the model works</summary>
  <p>Each drive reads one contiguous file on its own identical link. Divide Mbps by eight to get MB/s. The slower of link and drive sets the rate. Add the initial wait to the file size in MB divided by that rate. The bars show the fraction of the file delivered. Sizes are decimal.</p>
  <p>The Seagate Exos M ST30000NM004K peaks at ${disk.rate} MB/s on the outer tracks. Assume negligible access time when ready or a typical ${disk.standby} s spin-up. LTO-10 streams at up to ${tape.rate} MB/s. Allow ${tape.load} s to load and an average ${tape.position} s (LA) or ${pa.position} s (PA) to position the tape. <a href="${escapeText(experimentLink("film"))}">See how ${pa.gb / 1000} TB fits.</a></p>
  <p>The file fits after the start. Delays stay fixed. Assume sustained rated speeds and a fast receiver. No library robot, queues, cache, protocol overhead, retries or compression. Small differences in the arithmetic cannot predict a real finish.</p>
 </details></div>`;
}

const mount: Experiment["mount"] = (root, data, commit) => {
  const get = <T extends HTMLElement = HTMLElement>(s: string) =>
    root.querySelector<T>(s)!;
  const input = (key: string) => get<HTMLInputElement>("#race-" + key);
  const file = input("file"),
    link = input("link"),
    clock = input("clock"),
    range = input("size");
  const panel = get(".race-plot");
  const selectors = ["disk", "cartridge", "tape"] as const;
  const select = (key: string) => get<HTMLSelectElement>("#race-" + key);
  const action = (id: string) => get<HTMLButtonElement>("#race-" + id);
  root
    .querySelectorAll("fieldset")
    .forEach((field) => (field.disabled = false));
  let result = race(data, opening);
  let drag:
    { start: number; mb: number; elapsed: number; scale: number } | undefined;
  function draw() {
    panel.innerHTML = plot(
      result,
      Math.max(260, panel.clientWidth),
      drag?.mb,
      drag?.elapsed,
    );
  }
  function update(state: Selection) {
    result = race(data, state);
    const { title, reason, crossing, speed, target, minMbps } =
      describe(result);
    if (get(".race-answer h2").textContent !== title)
      get(".race-answer h2").textContent = title;
    if (get(".race-answer p").textContent !== reason)
      get(".race-answer p").textContent = reason;
    get(".race-sources").innerHTML = readout(result);
    draw();
    get("#race-gb").textContent = size(state.mb);
    file.value = String(state.mb);
    link.value = state.mbps === "uncapped" ? "" : String(state.mbps);
    link.required = state.mbps !== "uncapped";
    link.placeholder = link.required ? "" : "∞";
    range.value = String(1000 * Math.log10(state.mb / minFile));
    range.setAttribute("aria-valuetext", size(state.mb));
    root
      .querySelectorAll<HTMLButtonElement>("[data-link]")
      .forEach(
        (b) => (b.ariaPressed = String(b.dataset.link === String(state.mbps))),
      );
    const now = time(result.now, result.near);
    get("#race-now").textContent = now;
    clock.value = String(Math.round((result.now / result.last) * divisions));
    clock.setAttribute("aria-valuetext", now);
    action("first").ariaPressed = String(state.clock === "first");
    action("end").ariaPressed = String(state.clock === divisions);
    for (const key of selectors) select(key).value = state[key];
    const { waits } = devices(data, state.cartridge);
    starts.forEach(
      (id, i) =>
        (select("tape").options[i].textContent =
          startNames[id] + " · " + waits[id] + " s"),
    );
    get(".local-result span").textContent = result.near
      ? title + " " + reason
      : title;
    get("#race-cross").textContent = crossing;
    get("#race-speed").textContent = speed;
    const tie = action("target");
    tie.hidden = target === null || target === state.mb;
    if (target !== null) {
      tie.textContent =
        (result.crossing!.mb === target ? "Try the tie · " : "Try ") +
        number(target) +
        " MB";
      tie.onclick = () => {
        change({ mb: target });
        const verdict = get("#race-result");
        verdict.focus({ preventScroll: true });
        verdict.scrollIntoView({ block: "start" });
      };
    }
    for (const id of ["below", "above"]) {
      const b = action(id);
      b.hidden = minMbps === null;
      if (minMbps !== null) {
        const mbps = id === "below" ? minMbps - 1 : minMbps;
        b.textContent = number(mbps) + " Mbps";
        b.ariaPressed = String(mbps === state.mbps);
        b.onclick = () => {
          if (mbps !== state.mbps) change({ mbps });
        };
      }
    }
  }
  function change(patch: Partial<Selection>, continuous = false) {
    update({ ...result.state, clock: "first", ...patch });
    commit(parameters(result.state), continuous);
  }
  for (const field of [file, link]) {
    field.onchange = () => {
      if (!field.value || !field.reportValidity()) {
        update(result.state);
        return;
      }
      change(
        field === file
          ? { mb: field.valueAsNumber }
          : { mbps: field.valueAsNumber },
      );
    };
    field.onkeydown = (e) => {
      if (e.key === "Enter") field.blur();
    };
  }
  range.oninput = () =>
    change(
      { mb: Math.round(minFile * 10 ** (range.valueAsNumber / 1000)) },
      true,
    );
  clock.oninput = () => change({ clock: clock.valueAsNumber }, true);
  action("first").onclick = () => change({ clock: "first" });
  action("end").onclick = () => change({ clock: divisions });
  for (const mbps of presets)
    get(`[data-link="${mbps}"]`).onclick = () => change({ mbps });
  for (const key of selectors)
    select(key).onchange = () => {
      const p = parameters(result.state);
      p.set(key, select(key).value);
      change({ ...selection(p), clock: "first" });
    };
  panel.onpointerdown = (e) => {
    if (!(e.target instanceof Element) || !e.target.closest("[data-target]"))
      return;
    e.preventDefault();
    panel.setPointerCapture(e.pointerId);
    drag = {
      start: e.clientY,
      mb: result.state.mb,
      elapsed: result.last,
      scale: Number(panel.querySelector("svg")!.dataset.scale),
    };
  };
  panel.onpointermove = (e) => {
    if (!drag || !panel.hasPointerCapture(e.pointerId)) return;
    const mb = drag.mb * (1 + (drag.start - e.clientY) / drag.scale);
    change(
      {
        mb: Math.max(
          minFile,
          Math.min(maxFile, Math.round(Math.min(mb, drag.mb * 1.12))),
        ),
      },
      true,
    );
  };
  panel.onlostpointercapture = () => {
    drag = undefined;
    draw();
    panel.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const resize = new ResizeObserver(draw);
  resize.observe(panel);
  return {
    restore(params) {
      drag = undefined;
      update(selection(params));
    },
    print: () => printRace(result),
    destroy: () => resize.disconnect(),
  };
};
const experiment: Experiment = {
  normalize: (p) => parameters(selection(p)),
  initial,
  mount,
};
export default experiment;
