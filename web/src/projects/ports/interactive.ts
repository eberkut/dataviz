import { createNavigation } from "../../lib/navigation";
import { bindViewTools } from "../../lib/view-tools";
import { quay, tide } from "./charts";
import { chart } from "./export";
import {
  crossover,
  contrast,
  countryName,
  createModel,
  parseSnapshot,
} from "./model";
import { parameters, parseState, type State } from "./state";
import {
  comparison,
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

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

function read() {
  try {
    return parseSnapshot(JSON.parse(get("snapshot").textContent!));
  } catch (cause) {
    get("view-static").textContent =
      "The interactive figures could not be verified. Only the starting example is available.";
    throw new Error("Invalid port snapshot", { cause });
  }
}

const data = read();
const model = createModel(data);
const digest = get("snapshot").dataset.sha256!;
const nav = createNavigation(history);
const select = (key: string) => get<HTMLSelectElement>(key);
const year = get<HTMLInputElement>("year");
const plot = get("plot");
const inspect = get("inspect");
const spain = { ...model.defaults, year: 2025, country: "ES" };
const showSpain = Boolean(reversal(model.select(spain)));
let current = model.select();
let width = plot.clientWidth;

function link() {
  const url = new URL(location.pathname, location.origin);
  const params = parameters(current.state);
  params.set("edition", data.edition);
  params.set("sha256", digest);
  url.search = params.toString();
  return url.href;
}
const clear = bindViewTools(link, () => chart(current, link(), digest));

function draw() {
  const timeline = current.state.history;
  get("quay").hidden = timeline;
  get("tide").hidden = !timeline;
  get(timeline ? "tide" : "quay").innerHTML = timeline
    ? tide(current, width)
    : quay(current, width);
}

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
  const pair = contrast(rows);
  const example = get("example");
  example.hidden = !pair || (pair[0] === port && pair[1] === peer);
  if (pair) {
    const [a, b] = pair;
    example.textContent = "Try " + name(a) + " and " + name(b);
    example.onclick = () => {
      update({ port: a.code, peer: b.code, split: true });
      select("port").focus({ preventScroll: true });
      get("comparison").scrollIntoView({ block: "nearest" });
    };
  }
  get("match").textContent = !port
    ? rows.length === 1
      ? "Select the port for quarterly figures."
      : "Choose a port to find its closest match by overall empty share."
    : !peer
      ? "Only one port qualifies."
      : state.peer
        ? "▼ First port · ▲ Comparison"
        : "▼ First port · ▲ Closest overall share";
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
        : "Select a column to compare ports.";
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
  get("pins").hidden = timeline || empty;
  get("port-legend").hidden = get("directions").hidden = timeline;
  get("widths").hidden = !pooled;
  get("band").hidden = !s.split;
  get("weights").textContent =
    (pooled
      ? "Each share uses the traffic in that direction."
      : "Each port counts equally.") +
    " Traffic is measured in twenty-foot equivalent units (TEU).";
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
  if (!timeline) showPins();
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
  const stale =
    (params.has("edition") && params.get("edition") !== data.edition) ||
    (params.has("sha256") && params.get("sha256") !== digest);
  const changed = Object.entries(current.state).some(
    ([key, value]) =>
      params.has(key) &&
      params.get(key) !==
        String(typeof value === "boolean" ? Number(value) : value),
  );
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
    return event.target.closest<SVGElement>("[data-port],[data-year]")?.dataset;
}
plot.onpointerover = (event) => {
  const target = mark(event);
  const row = target?.port && current.rows.find((r) => r.code === target.port);
  const point =
    target?.year &&
    current.history.find((item) => item.year === Number(target.year));
  if (row) inspect.textContent = readout(row);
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
inspect.hidden = false;
restore();
document.body.dataset.ready = "true";
performance.mark("chart-ready");
