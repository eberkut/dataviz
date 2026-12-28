import {
  createNavigation,
  differentEdition,
  editionUrl,
  adjustedOptions,
} from "../../lib/navigation";
import { bindViewTools, byId as get, readSnapshot } from "../../lib/view-tools";
import { quay, tide } from "./charts";
import { chart } from "./export";
import { crossover, countryName, createModel, parseSnapshot } from "./model";
import { parameters, parseState, type State } from "./state";
import {
  comparison,
  exampleLabel,
  directions,
  finding,
  name,
  quarters,
  readout,
  register,
  reversal,
  volume,
  sample,
  share,
  summary,
} from "./view";

const { data, digest } = readSnapshot(parseSnapshot, "port");
const model = createModel(data);
const nav = createNavigation(history);
const select = (key: string) => get<HTMLSelectElement>(key);
const year = get<HTMLInputElement>("year");
const plot = get("plot");
const inspect = get("inspect");
const spain = { ...model.defaults, year: 2025, country: "ES" };
const showSpain = Boolean(reversal(model.select(spain)));
let current = model.select();
let width = plot.clientWidth;

const link = () => editionUrl(parameters(current.state), data.edition, digest);
const clear = bindViewTools(link, () => chart(current, link(), digest));

function draw() {
  const timeline = current.state.history;
  get("quay").hidden = timeline;
  get("tide").hidden = !timeline;
  const container = get(timeline ? "tide" : "quay");
  container.innerHTML = timeline ? tide(current, width) : quay(current, width);
  // A direct listener keeps touch hit testing from favouring adjacent columns.
  container
    .querySelector("[data-example]")
    ?.addEventListener("click", openExample);
}

function openExample() {
  if (!current.example) return;
  const [a, b] = current.example;
  update({ port: a.code, peer: b.code, split: true });
  select("port").focus({ preventScroll: true });
  get("pins").scrollIntoView({ block: "start" });
}
get("example").onclick = openExample;

function showPins() {
  const { port, peer, rows, state } = current;
  const sorted = rows.toSorted((a, b) => a.name.localeCompare(b.name, "en"));
  const options = sorted.map((row) => new Option(name(row), row.code));
  select("port").replaceChildren(new Option("Choose a port", ""), ...options);
  select("port").value = state.port;
  get("other").hidden = !peer;
  if (peer) {
    select("peer").replaceChildren(
      new Option("Closest overall share", ""),
      ...sorted
        .filter((row) => row !== port)
        .map((row) => new Option(name(row), row.code)),
    );
    select("peer").value = state.peer;
  }
  const pair = current.example;
  const example = get("example");
  example.hidden = !pair || (pair[0] === port && pair[1] === peer);
  if (pair) example.textContent = exampleLabel(...pair);
  get("match").textContent = !port
    ? rows.length === 1
      ? "Select the port for quarterly figures."
      : "Choose a port to find its closest match by overall empty share."
    : !peer
      ? "Only one port qualifies."
      : state.peer
        ? "▼ First port · ▲ Comparison"
        : "▼ First port · ▲ Closest overall share";
  if (peer) get("match").textContent += " · Each port includes all routes.";
  get("return").hidden =
    get("comparison").hidden =
    get("quarters").hidden =
      !port;
  get("first").innerHTML = port ? comparison(port) : "";
  get("second").innerHTML = peer ? comparison(peer) : "";
  if (get<HTMLDetailsElement>("quarters").open) showQuarters();
}

function showQuarters() {
  const { port, peer } = current;
  get("quarter-tables").innerHTML = port
    ? quarters(port, model.years) + (peer ? quarters(peer, model.years) : "")
    : "";
}

function hint() {
  const { port, peer, state } = current;
  if (state.history) inspect.textContent = "Select a year to read both shares.";
  else if (port)
    inspect.textContent =
      "▼ " +
      name(port) +
      " " +
      share(port.overall) +
      (peer ? " · ▲ " + name(peer) + " " + share(peer.overall) : "") +
      " overall";
  else
    inspect.textContent =
      current.rows.length === 1
        ? "Select the column for quarterly figures."
        : "Select a column.";
}

function render() {
  clear();
  const { state: s, rows, panelSize } = current;
  const timeline = s.history;
  year.value = get("year-value").textContent = String(s.year);
  select("scope").value = s.scope;
  select("floor").value = String(s.floor);
  select("country").replaceChildren(
    new Option("All countries", ""),
    ...model.countries(s.scope).map((c) => new Option(countryName(c), c)),
  );
  select("country").value = s.country;
  const area = s.country
    ? countryName(s.country)
    : s.scope === "eu"
      ? "EU countries"
      : "All reporting countries";
  get("selection").textContent =
    area +
    " · " +
    (s.floor ? volume(s.floor) + "+ TEU" : "All sizes") +
    " · " +
    s.year;
  const pooled = s.weight === "pooled";
  for (const [id, on] of Object.entries({
    annual: !timeline,
    history: timeline,
    overall: !s.split,
    split: s.split,
    equal: !pooled,
    pooled,
  }))
    get(id).setAttribute("aria-pressed", String(on));
  get("panel").hidden = get("time-legend").hidden = !timeline;
  get("annual-size").textContent =
    `In ${s.year} alone, ${rows.length} ${rows.length === 1 ? "port qualifies" : "ports qualify"}.`;
  get("sample").textContent = sample(current);
  get("finding").textContent = finding(current);
  const empty = !(timeline ? panelSize : rows.length);
  get("plot").hidden = get("register").hidden = empty;
  get("find-port").hidden = get("pins").hidden = timeline || empty;
  get("port-legend").hidden = get("directions").hidden = timeline;
  get("widths").hidden = !pooled;
  get("band").hidden = !s.split;
  get("summary").innerHTML = summary(current);
  const change = reversal(current);
  get("reversal").textContent = change;
  get("reversal").hidden = !change;
  const crossing = timeline && crossover(current);
  get("crossing").textContent = crossing
    ? "◆ Departures pull ahead in " + crossing
    : "";
  get("spain").hidden =
    timeline ||
    !showSpain ||
    (s.country === spain.country &&
      s.floor === spain.floor &&
      s.year === spain.year);
  get("trend").textContent = timeline
    ? "Return to individual ports →"
    : "Compare the same ports over time →";
  const pins =
    !timeline && current.port
      ? [readout(current.port), current.peer ? readout(current.peer) : ""].join(
          ". ",
        )
      : "";
  get("announcement").textContent = [
    get("sample").textContent,
    get("finding").textContent,
    Array.from(
      get("summary").querySelectorAll(".current span"),
      (item) => item.textContent,
    ).join(", "),
    change,
    pins,
  ]
    .filter(Boolean)
    .join(" ");
  get("unit").textContent = timeline ? "Year" : "Port";
  get("caption").textContent =
    "Empty shares and total traffic " +
    (timeline ? "for the same ports each year" : "in " + s.year);
  get("rows").innerHTML = register(current);
  get<HTMLButtonElement>("view-svg").disabled = get<HTMLButtonElement>(
    "view-png",
  ).disabled = empty;
  hint();
  if (timeline) get("example").hidden = true;
  else showPins();
  draw();
}

function notice(text: string) {
  get("notice").hidden = !text;
  get("notice").textContent = text;
}

function restore() {
  nav.cancel();
  const params = new URLSearchParams(location.search);
  current = model.select(parseState(params));
  const stale = differentEdition(params, data.edition, digest);
  const changed = adjustedOptions(params, current.state);
  notice(
    [
      stale
        ? "This link refers to a different edition. The current edition is shown."
        : "",
      changed ? "Some options are unavailable. Check the selection below." : "",
    ]
      .join(" ")
      .trim(),
  );
  render();
}

function update(patch: Partial<State>, replace = false) {
  const next = { ...current.state, ...patch };
  current = model.select(next);
  notice(
    next.port !== current.state.port || next.peer !== current.state.peer
      ? "A selected port no longer qualifies. The comparison has changed."
      : "",
  );
  render();
  if (replace) nav.replace(link());
  else nav.push(link());
}

get("quarters").ontoggle = showQuarters;
get("spain").onclick = () => {
  update(spain);
  get("finding").tabIndex = -1;
  get("finding").focus({ preventScroll: true });
  get("sample").scrollIntoView({ block: "start" });
};
get("trend").onclick = () => {
  update({ history: !current.state.history });
  get(current.state.history ? "history" : "annual").focus({
    preventScroll: true,
  });
  get("sample").scrollIntoView({ block: "start" });
};
get("annual").onclick = () => update({ history: false });
get("history").onclick = () => update({ history: true });
get("split").onclick = () => update({ split: true });
get("overall").onclick = () => update({ split: false });
get("equal").onclick = () => update({ weight: "equal" });
get("pooled").onclick = () => update({ weight: "pooled" });
get("reset").onclick = () => update(model.defaults);
year.oninput = () => update({ year: year.valueAsNumber }, true);
year.onchange = nav.flush;
select("scope").onchange = () =>
  update({ scope: select("scope").value === "eu" ? "eu" : "all", country: "" });
select("country").onchange = () => update({ country: select("country").value });
select("floor").onchange = () =>
  update({ floor: Number(select("floor").value) });
select("port").onchange = () =>
  update({ port: select("port").value, peer: "" });
select("peer").onchange = () => update({ peer: select("peer").value });
function mark(event: Event) {
  if (event.target instanceof Element)
    return event.target.closest<SVGElement>(
      "[data-port],[data-year],[data-example]",
    )?.dataset;
}
plot.onpointerover = (event) => {
  const target = mark(event);
  const row = target?.port && current.rows.find((r) => r.code === target.port);
  const point =
    target?.year &&
    current.history.find((item) => item.year === Number(target.year));
  if (target?.example !== undefined && current.example)
    inspect.textContent =
      current.example.map((r) => name(r) + " " + share(r.overall)).join(" / ") +
      " overall";
  else if (row) inspect.textContent = readout(row);
  else if (point && point.summary) {
    const pair = directions(point.summary);
    inspect.textContent = `${point.year} · ${pair.arriving} arriving · ${pair.departing} departing`;
  } else hint();
};
plot.onpointerleave = hint;
plot.onclick = (event) => {
  const target = mark(event);
  if (target?.port) {
    update({ port: target.port, peer: "" });
    get("comparison").scrollIntoView({ block: "nearest" });
  } else if (target?.year) update({ year: Number(target.year) });
};

nav.bindSections();
window.addEventListener("popstate", () => {
  if (nav.selectionChanged()) restore();
});
new ResizeObserver(([entry]) => {
  const size = Math.round(entry.contentRect.width);
  if (size && size !== width) {
    width = size;
    draw();
  }
}).observe(plot);
for (const el of document.querySelectorAll<HTMLElement>(".enhance"))
  el.hidden = false;
get("static-scope").hidden = true;
restore();
document.body.dataset.ready = "true";
performance.mark("chart-ready");
