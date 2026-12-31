import { escapeText as esc } from "../../../lib/markup";
import type { Data, Experiment } from "../types";
import { caution, print, scales, scatter, source, strips } from "./charts";
import {
  compare,
  count,
  coverage,
  dates,
  eligible,
  floors,
  groups,
  months,
  name,
  opening,
  overview,
  parameters,
  parse,
  partners,
  rtt,
  shortfall,
  speed,
  type Panel,
  type State,
} from "./model";
import "./observed.css";

function result(panel: Panel, state: State) {
  const pair = compare(panel, state);
  if (!pair) return "Annual comparison unavailable at this minimum.";
  const rows = [pair.a[state.month], pair.b[state.month]];
  return `<div><div class="eyebrow">${pair.label}</div><p class="verdict">${esc(pair.answer)}</p></div>
 <table class="metrics"><thead><tr><th>${dates[state.month]}</th><th scope="col" class="first">● ${state.pin}</th><th scope="col" class="second">◆ ${state.peer}</th></tr></thead>
 <tbody><tr><th scope="row">Median speed · Mbps</th>${rows.map((r) => `<td>${speed(r, pair.digits)}</td>`).join("")}</tr>
 <tr><th scope="row">Median min RTT · ms</th>${rows.map((r) => `<td>${rtt(r)}</td>`).join("")}</tr>
 <tr><th scope="row">Tests</th>${rows.map((r) => `<td>${count(r[0])}</td>`).join("")}</tr></tbody></table>`;
}
function records(panel: Panel, state: State) {
  const pair = compare(panel, state);
  if (!pair) return "";
  return `<table><caption>Monthly medians and test counts for ${esc(name(state.pin))} and ${esc(name(state.peer))}</caption><thead><tr><th scope="col">Month</th>
 ${[state.pin, state.peer].map((c) => `<th scope="col">${c} Mbps</th><th scope="col">${c} min RTT (ms)</th><th scope="col">${c} tests</th>`).join("")}</tr></thead>
 <tbody>${dates.map((d, i) => `<tr><th scope="row">${d}</th>${[pair.a[i], pair.b[i]].map((r) => `<td>${speed(r, 6)}</td><td>${rtt(r)}</td><td>${count(r[0])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
function controls(panels: Panel[]) {
  const headings = [
    "Tests",
    "Places",
    "Pairs",
    "Trade-off",
    "Leads both",
    "Mixed",
    "Both gaps ≥20%",
  ];
  return `<div class="observed">
 <p class="measurement">Each M-Lab test records download speed and the shortest time a signal takes to travel there and back (RTT). The two medians describe a month of tests. They cannot predict the result for a single connection.</p>
 <div class="choices">
 ${["Pin a place", "Compare with"]
   .map(
     (
       label,
       i,
     ) => `<label class="${i ? "second" : "first"}"><span aria-hidden="true">${i ? "◆" : "●"}</span> ${label}
 <input aria-label="${label}" type="search" list="measured-places" aria-describedby="place-help" autocomplete="off"></label>`,
   )
   .join("")}
 <datalist id="measured-places"></datalist>
 <label>Month<select>${months.map((m, i) => `<option value="${m}">${dates[i]}</option>`).join("")}</select></label></div>
 <small id="place-help">Enter a name or two-letter code.</small>
 <div class="warning" role="status"></div>
 <div class="result" id="monthly-result" aria-live="polite" aria-atomic="true"></div>
 <div class="plots">
 <section><h2></h2><div class="field"></div><p class="field-note"></p></section>
 <section><h2>Which place led each month?</h2><div class="strips"></div><p class="key"></p><div class="changes"></div></section>
 </div>
 <section class="partners"><h2></h2>
 <a class="local-result" href="#monthly-result"><span></span> <b>See values ↑</b></a>
 <div class="groups"></div><div class="peers"></div></section>
 <p class="overview"></p>
 <details><summary>Test minimum and coverage</summary>
 <p>Minimum tests in every month</p><div class="floors">${panels.map((p) => `<button data-floor="${p.floor}">${count(p.floor)}</button>`).join("")}</div>
 <div class="scroll" tabindex="0" role="region" aria-label="Coverage by minimum"><table>
 <thead><tr>${headings.map((t) => `<th scope="col">${t}</th>`).join("")}</tr></thead>
 <tbody>${panels.map((p) => `<tr><th scope="row">${count(p.floor)}</th>${[p.codes.length, p.pairs, ...p.totals, p.strong].map((n) => `<td>${count(n)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
 <p>Each pair counts once. In a trade-off, one place had both the higher median speed and the longer median round trip every month. The last column counts trade-offs with both gaps at least 20% each month.</p></details>
 <details class="monthly"><summary>Monthly values for both places</summary><div class="records scroll" tabindex="0" role="region" aria-label="All monthly values"></div></details>
 <p>${source} Participation, devices, routes and servers vary.</p></div>`;
}
function choice(code: string) {
  return name(code) + " · " + code;
}

const experiment: Experiment = {
  normalize: (params, data) => parameters(parse(params, data.places)),
  initial(data: Data) {
    const panel = coverage(data.places, opening.floor);
    return `<div class="observed"><h2>France and the United Kingdom</h2><div class="result">${result(panel, opening)}</div>
  <p>${overview(panel)}</p><p>${source} ${caution}</p><div class="scroll">${records(panel, opening)}</div></div>`;
  },
  mount(root, { places }, commit) {
    const panels = floors.map((f) => coverage(places, f));
    let state = opening,
      panel = panels[1],
      previous = state.floor;
    let lists: string[][] = [],
      group = 0;
    root.innerHTML = controls(panels);
    const get = <T extends HTMLElement = HTMLElement>(s: string) =>
      root.querySelector<T>(s)!;
    const fields = Array.from(root.querySelectorAll("input"));
    const month = get<HTMLSelectElement>("select"),
      field = get(".field"),
      timeline = get(".strips"),
      warning = get(".warning");
    const listeners = new AbortController();
    const { signal } = listeners;
    function draw() {
      const pair = compare(panel, state);
      field.innerHTML = scatter(panel, state, Math.max(260, field.clientWidth));
      timeline.innerHTML = pair
        ? strips(pair, state, Math.max(260, timeline.clientWidth))
        : "";
    }
    function showGroup() {
      get(".groups").innerHTML = groups
        .map(
          (label, j) =>
            `<button data-group="${j}" aria-pressed="${group === j}">${label} <b>${lists[j].length}</b></button>`,
        )
        .join("");
      get(".peers").innerHTML =
        lists[group]
          .map(
            (c) =>
              `<button data-peer="${c}" aria-pressed="${state.peer === c}" aria-label="${c} · Compare with ${esc(name(c))}" title="${esc(name(c))}">${c}</button>`,
          )
          .join("") || "No other places in this group at the current minimum.";
    }
    function update(next: State) {
      const changed =
        state.pin !== next.pin ||
        state.peer !== next.peer ||
        state.floor !== next.floor ||
        !lists.length;
      if (state.floor !== next.floor) previous = state.floor;
      state = next;
      const { pin, peer, floor } = state;
      panel = panels.find((p) => p.floor === floor)!;
      const pair = compare(panel, state);
      month.value = months[state.month];
      get(".local-result").hidden = !pair;
      get(".local-result span").textContent = pair
        ? dates[state.month] + " · " + pair.answer
        : "";
      get(".result").innerHTML = result(panel, state);
      get(".plots h2").textContent =
        panel.codes.length + " places in " + dates[state.month];
      get(".field-note").textContent =
        "Pick a dot to compare. " +
        (pair ? "Paths trace the year. " : "") +
        scales(panel);
      timeline.parentElement!.hidden = !pair;
      if (changed) {
        fields[0].value = name(pin);
        fields[1].value = name(peer);
        get("datalist").innerHTML = panel.codes
          .map((c) => `<option value="${esc(choice(c))}"></option>`)
          .join("");
        const fallback = [previous, ...floors].find((f) =>
          [pin, peer].every((c) => eligible(places[c], f)),
        )!;
        warning.innerHTML = pair
          ? ""
          : esc(shortfall(places, state)) +
            ` <button data-floor="${fallback}">Return to ${count(fallback)} tests</button>`;
        root
          .querySelectorAll<HTMLElement>(".floors button")
          .forEach((b) =>
            b.setAttribute(
              "aria-pressed",
              String(Number(b.dataset.floor) === floor),
            ),
          );
        get(".overview").textContent = overview(panel);
        get(".monthly").hidden = !pair;
        get(".records").innerHTML = records(panel, state);
        get(".key").innerHTML =
          `<span class="first">● ${pin} solid</span> · <span class="second">◆ ${peer} dashed</span> · Pick a month.`;
        get(".changes").innerHTML = pair?.changes.length
          ? "The lead changed in " +
            pair.changes
              .map((i) => `<button data-month="${i}">${dates[i]}</button>`)
              .join(" ")
          : "";
        get(".partners").hidden = !panel.rows[pin];
        get(".partners h2").textContent =
          name(pin) +
          " compared with " +
          (panel.codes.length - 1) +
          " other places · Nov 2025 – Oct 2026";
        lists = partners(panel, pin);
        group = pair?.group ?? 0;
        showGroup();
      }
      draw();
    }
    function change(next: State) {
      update(next);
      commit(parameters(next));
    }
    function selectPlace(c: string, i: number) {
      if (c === (i ? state.pin : state.peer)) {
        fields[i].setCustomValidity("Choose two different places.");
        fields[i].reportValidity();
        return;
      }
      change({ ...state, [i ? "peer" : "pin"]: c });
    }
    fields.forEach((input, i) => {
      const current = () => name(i ? state.peer : state.pin);
      input.onfocus = () => {
        input.select();
      };
      input.onblur = () => {
        input.setCustomValidity("");
        input.value = current();
      };
      const search = () => {
        input.setCustomValidity("");
        const query = input.value.trim().toLowerCase();
        const c = panel.codes.find((c) =>
          [c, name(c), choice(c)].some((s) => s.toLowerCase() === query),
        );
        if (c) {
          selectPlace(c, i);
          input.value = current();
        } else {
          input.setCustomValidity(
            "Choose a place listed for this test minimum.",
          );
          input.reportValidity();
        }
      };
      input.onchange = () => {
        if (input.value !== current()) search();
      };
      input.oninput = () => {
        input.setCustomValidity("");
        if (input.value.includes(" · ")) search();
      };
      input.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          search();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          input.setCustomValidity("");
          input.value = current();
          input.select();
        }
      };
    });
    month.onchange = () => change({ ...state, month: month.selectedIndex });
    root.addEventListener(
      "click",
      (event) => {
        const target = (event.target as Element).closest<HTMLElement>(
          "button,[data-dot],[data-month]",
        );
        if (!target) return;
        const d = target.dataset;
        if (d.floor) {
          change({ ...state, floor: Number(d.floor) });
          const recovery = warning.querySelector("button");
          if (recovery) {
            recovery.focus({ preventScroll: true });
            warning.scrollIntoView({ block: "center" });
          } else if (!target.isConnected) fields[0].focus();
        }
        if (d.group) {
          group = Number(d.group);
          showGroup();
          get(`[data-group="${group}"]`).focus({ preventScroll: true });
        }
        if (d.peer || d.dot) {
          const c = (d.peer || d.dot)!;
          if (c !== state.pin) selectPlace(c, 1);
          if (d.peer) get(`[data-peer="${c}"]`).focus({ preventScroll: true });
        }
        if (d.month) change({ ...state, month: Number(d.month) });
      },
      { signal },
    );
    const observer = new ResizeObserver(draw);
    observer.observe(field);
    observer.observe(timeline);
    return {
      restore: (params) => update(parse(params, places)),
      print: () => print(places, panel, state),
      destroy: () => {
        listeners.abort();
        observer.disconnect();
      },
    };
  },
};
export default experiment;
