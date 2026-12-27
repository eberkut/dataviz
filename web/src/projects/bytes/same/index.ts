import { experimentLink } from "../links";
import type { Experiment } from "../types";
import {
  compare,
  defaults,
  bounds,
  encode,
  parse,
  time,
  number,
  type Selection,
  type Result,
} from "./model";
import { ribbons, curves, printModel } from "./drawing";
import "./same.css";

function timelines(result: Result, width: number) {
  const { graphic, height, note } = ribbons(result, width);
  return `<svg height="${height}" role="img" aria-label="${result.rows.map((r) => r.name + ": " + time(r.waiting) + " waiting and " + time(r.moving) + " moving, " + time(r.total) + " total").join(". ")}" viewBox="0 0 ${width} ${height}">${graphic}</svg><p class="hint">${note}</p>`;
}
function threshold(result: Result, width: number) {
  const { graphic, height } = curves(result, width);
  return `<div class="key">${result.rows.map((r, i) => `<b>${i ? "◇" : "●"} ${r.name} · ${time(r.total)}</b>`).join("")}</div>
 <svg role="img" aria-label="Completion time by request count. ${result.threshold}" viewBox="0 0 ${width} ${height}">${graphic}</svg>
 <p class="hint">Lower means quicker. A is solid and B is dashed.</p>`;
}
function batch(result: Result) {
  return result.requests === 1
    ? "One request carries the whole file."
    : `If you know all the inputs up front, you could send one request for the entire file. That takes ${time(result.rows[0].moving + result.rows[0].wait)} on A and ${time(result.rows[1].moving + result.rows[1].wait)} on B.`;
}
function field(key: keyof Selection, label: string) {
  return `<label>${label}<input type="number" required data-key="${key}" min="1" max="${bounds[key]}" value="${defaults[key]}"></label>`;
}
const experiment: Experiment = {
  normalize: (params) => encode(parse(params)),
  initial() {
    const result = compare(defaults);
    return `<section class="network">
 <p class="premise">Send the same <b id="payload">${result.mb} MB</b> over two hypothetical connections. Each request waits for the previous reply. <span id="contrast">B moves data faster, but every reply takes longer to start.</span></p>
 <div class="desk">
 <div class="timelines">${timelines(result, 770)}</div>
 <div class="controls">
 <label for="requests"><output id="count" for="requests">${result.requests}</output> <span>requests</span></label>
 <div class="adjust" hidden>
 <button aria-label="Remove one request" data-remove>−</button><button data-add>Add a request +</button>
 </div>
 <input id="requests" type="range" min="1" max="1000" value="${result.requests}" hidden>
 <div class="presets" hidden>${[1, 10, 11, 100, 1000].map((n) => `<button data-count="${n}">${number(n)}</button>`).join("")}</div>
 <div role="status"><h2 class="winner">${result.outcome}</h2><p class="hint" id="prompt"></p></div>
 </div></div>
 <div class="options">
 <details hidden><summary>Change file size and connections</summary>
 <div class="fields">${field("mb", "File size (MB)")}${field("a", "A · Mbps")}${field("waitA", "A · round trip (ms)")}${field("b", "B · Mbps")}${field("waitB", "B · round trip (ms)")}</div>
 </details>
 <a data-measured href="${experimentLink("same", new URLSearchParams({ view: "observations" }))}#measurements">Compare real network tests →</a>
 </div>
 <div class="crossing">
 <div class="curves">${threshold(result, 510)}</div>
 <div><h2>How many requests can you afford?</h2>
 <p id="threshold">${result.threshold}</p>
 <p class="hint" id="batch">${batch(result)}</p><button hidden id="together">Try one request</button></div></div>
 <p class="hint">Each request adds one round trip, the time for a signal to go there and back. Both connections are open and sustain the selected rate. The model omits server work and packet loss. <a href="https://datatracker.ietf.org/doc/html/rfc6349">TCP throughput limits</a> can slow a real transfer.</p>
 </section>`;
  },
  mount(root, _data, commit) {
    const get = <T extends HTMLElement = HTMLElement>(s: string) =>
      root.querySelector<T>(s)!;
    const slider = get<HTMLInputElement>("#requests");
    const fields = root.querySelectorAll<HTMLInputElement>("[data-key]");
    const presets = root.querySelectorAll<HTMLButtonElement>("[data-count]");
    const timeline = get(".timelines"),
      plot = get(".curves");
    let state = defaults;
    function draw() {
      const result = compare(state);
      timeline.innerHTML = timelines(
        result,
        Math.max(260, timeline.clientWidth),
      );
      plot.innerHTML = threshold(result, Math.max(260, plot.clientWidth));
    }
    function restore(params: URLSearchParams) {
      state = parse(params);
      const { requests: n, mb, a, b, waitA, waitB } = state;
      const result = compare(state);
      get("#payload").textContent = mb + " MB";
      get("#contrast").textContent =
        (a - b) * (waitA - waitB) > 0
          ? (a > b ? "A" : "B") +
            " moves data faster, but every reply takes longer to start."
          : "";
      get("#count").textContent = number(n);
      get(".controls label span").textContent =
        n === 1 ? "request" : "requests";
      slider.value = String(n);
      fields.forEach(
        (input) =>
          (input.value = String(state[input.dataset.key as keyof Selection])),
      );
      presets.forEach(
        (button) =>
          (button.ariaPressed = String(Number(button.dataset.count) === n)),
      );
      get<HTMLButtonElement>("[data-remove]").disabled = n === 1;
      get<HTMLButtonElement>("[data-add]").disabled = n === bounds.requests;
      get(".winner").textContent = result.outcome;
      get("#prompt").textContent =
        n === 10 ? "Add one request. The file stays the same size." : "";
      get("#threshold").textContent =
        result.threshold +
        " Each extra request costs " +
        waitA +
        " ms on A and " +
        waitB +
        " ms on B.";
      get("#batch").textContent = batch(result);
      get<HTMLButtonElement>("#together").disabled = n === 1;
      draw();
    }
    function change(selection: Selection, continuous = false) {
      const params = encode(selection);
      restore(params);
      commit(params, continuous);
    }
    function setCount(requests: number) {
      change({ ...state, requests });
    }
    root
      .querySelectorAll<HTMLElement>("[hidden]")
      .forEach((node) => (node.hidden = false));
    get("[data-remove]").onclick = () => setCount(state.requests - 1);
    get("[data-add]").onclick = () => setCount(state.requests + 1);
    get("#together").onclick = () => setCount(1);
    presets.forEach(
      (button) =>
        (button.onclick = () => setCount(Number(button.dataset.count))),
    );
    slider.oninput = () =>
      change({ ...state, requests: slider.valueAsNumber }, true);
    fields.forEach(
      (field) =>
        (field.onchange = () => {
          const key = field.dataset.key as keyof Selection;
          if (!field.reportValidity()) {
            field.value = String(state[key]);
            return;
          }
          change({ ...state, [key]: field.valueAsNumber });
        }),
    );
    const observer = new ResizeObserver(draw);
    observer.observe(timeline);
    return {
      restore,
      print: () => printModel(compare(state)),
      destroy: () => observer.disconnect(),
    };
  },
};
export default experiment;
