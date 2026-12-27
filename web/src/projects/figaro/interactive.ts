import {
  createNavigation,
  differentEdition,
  editionUrl,
  adjustedOptions,
} from "../../lib/navigation";
import { bindViewTools, byId as get } from "../../lib/view-tools";
import { sha256 } from "../../lib/digest";
import { graphic, colors } from "./charts";
import { weighting } from "./weighting";
import { chart } from "./export";
import {
  traceScale,
  country,
  money,
  parseSnapshot,
  select,
  type Data,
} from "./model";
import {
  defaults,
  labels,
  parseState,
  parameters,
  parts,
  type State,
  type Part,
} from "./state";
import {
  connectionsTable,
  detail,
  weave,
  boundaries,
  output,
  answer,
  across,
  residual,
  focus,
  guide,
  heading,
  leaders,
  ledger,
  originsTable,
  question,
  rankingTitle,
  scope,
} from "./view";

const input = (id: string) => get<HTMLSelectElement>(id);
const snapshot = get("snapshot");
const digest = snapshot.dataset.sha256!;
const nav = createNavigation(history);
let data = parseSnapshot(JSON.parse(snapshot.textContent), true);
let current = select(data, defaults);
let requested = defaults;
let pending: Promise<Data> | undefined;

const link = () => editionUrl(parameters(current.state), data.edition, digest);
const clear = bindViewTools(link, () => chart(current, link(), digest));

async function download() {
  const response = await fetch(get<HTMLAnchorElement>("dataset").href, {
    mode: "same-origin",
    redirect: "error",
  });
  if (!response.ok) throw Error("Missing edition");
  const bytes = await response.arrayBuffer();
  if ((await sha256(bytes)) !== digest) throw Error("Wrong edition");
  return parseSnapshot(JSON.parse(new TextDecoder().decode(bytes)));
}

function render() {
  const active = document.activeElement;
  const { state, producer, mean } = current;
  const connections = state.view === "connections";
  for (const view of ["fold", "connections"])
    get(view).setAttribute("aria-pressed", String(state.view === view));
  get("switch").textContent =
    question({ view: connections ? "fold" : "connections" }) + "\u00a0→";
  const factor = traceScale(current.rows, state.origin);
  get("scale").textContent = factor > 1 ? " · widths ×" + factor : "";
  const pin = !connections
    ? current.rows.find((row) => row.code === state.pin)
    : undefined;
  get("question").textContent =
    pin && producer ? "Who leads when suppliers count?" : question(state);
  get("guide").textContent = guide(current);
  get("example").hidden =
    requested.year !== defaults.year ||
    requested.industry !== defaults.industry ||
    !!pin;
  get("pair-label").hidden = !pin;
  if (pin) {
    get("primary").textContent = state.producer || "Avg.";
    get("secondary").textContent = pin.code;
  }
  for (const id of ["pair", "fabric", "fold-tools", "skip-strips"])
    get(id).hidden = connections;
  for (const id of ["pin", "order"] as const) input(id).value = state[id];
  for (const option of input("pin").options)
    option.disabled = !!producer && option.value === producer.code;
  for (const button of cuts)
    button.setAttribute(
      "aria-pressed",
      String(state.cut === button.dataset.cut),
    );
  const [inside, outside] = boundaries[state.cut];
  get("inside").textContent = inside;
  get("outside").textContent = outside;
  get("measure").textContent = state.part ? labels[state.part] : inside;
  get("measure").style.color = state.part ? colors[state.part] : "";
  get("answer").textContent = answer(current);
  get("scope").textContent = scope(state);
  get("heading").textContent =
    heading(current) + (pin ? " / " + country(pin.code) : "");
  get("detail").textContent =
    detail(current) +
    (pin
      ? ` ${country(pin.code)} output ${output(pin)}${pin.outputBn < 5 ? " (below €5bn)" : ""}.`
      : "");
  get("focus").textContent = focus(current);
  get("focus").hidden = !get("focus").textContent;
  const plot = get("chart");
  const previous = plot.dataset.cut;
  const slide =
    !connections &&
    previous &&
    previous !== state.cut &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const offsets = new Map<string, string>();
  if (slide)
    for (const row of plot.querySelectorAll<HTMLElement>(".strip"))
      offsets.set(
        row.dataset.producer!,
        row.querySelector<HTMLElement>(".tape")!.style.left,
      );
  plot.innerHTML = connections ? graphic(current) : weave(current, true);
  const paired = get("paired");
  paired.hidden = !pin || !producer;
  if (!paired.hidden) {
    paired.replaceChildren(
      ...[state.producer, state.pin].map((code) => {
        const row = document.createElement("div");
        row.className = "sample";
        row.append(
          ...Array.from(get("strip-" + code).children, (child) =>
            child.cloneNode(true),
          ),
        );
        return row;
      }),
    );
  }
  plot.dataset.cut = connections ? "" : state.cut;
  if (slide)
    for (const row of plot.querySelectorAll<HTMLElement>(".strip")) {
      const left = offsets.get(row.dataset.producer!);
      if (left)
        row
          .querySelector(".tape")!
          .animate([{ left }, {}], { duration: 420, easing: "ease-in-out" });
    }
  input("producer").value = state.producer;
  input("origin").value = state.origin;
  for (const option of input("origin").options)
    option.disabled = !!producer && option.value === producer.code;
  get("weighting").hidden = connections || !!producer || !!pin;
  if (!get("weighting").hidden) get("weights").innerHTML = weighting(current);
  for (const id of ["trace", "key", "ranking", "residual", "links"])
    get(id).hidden = !connections;
  if (connections) {
    get("residual").textContent = residual(current);
    get("links-title").textContent = state.origin
      ? "Compare contributions from " + country(state.origin) + " by producer"
      : "Leading foreign contributors for all 27 producers";
    get("link-table").innerHTML = connectionsTable(current);
    get("rank-title").textContent = rankingTitle(current);
    get("leaders").replaceChildren(
      ...leaders(current).map(({ code, value }) => {
        const button = document.createElement("button");
        button.id = "leader-" + code;
        button.textContent = country(code);
        const number = document.createElement("b");
        number.textContent = value;
        button.append(number);
        button.onclick = () => {
          update(state.origin ? { producer: code } : { origin: code });
          input(state.origin ? "producer" : "origin").focus();
        };
        return button;
      }),
    );
  }
  for (const part of parts) {
    const node = get(part);
    node.textContent = money((producer ?? mean)[part]);
    node.parentElement!.style.setProperty(
      "--amount",
      (producer ?? mean)[part] + "%",
    );
    node.parentElement!.setAttribute(
      "aria-pressed",
      String(!connections && part === state.part),
    );
  }
  for (const key of ["tax", "domestic", "withinEU"] as const)
    get(key).textContent = money((producer ?? mean)[key]);
  for (const key of [...parts, "tax", "domestic", "withinEU"] as const) {
    get("pin-" + key).hidden = !pin;
    get("pin-" + key).textContent = pin ? money(pin[key]) : "";
  }
  for (const button of highlights)
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.highlight === state.part),
    );
  get("breakdown").hidden = !producer;
  if (producer) {
    get("breakdown-title").textContent =
      country(producer.code) + " · all contributing countries";
    get("origins").innerHTML = originsTable(producer);
  }
  get("accounts").innerHTML = ledger(current, true);
  if (active?.id && !active.isConnected) {
    const restored = document.getElementById(active.id);
    restored?.focus({ preventScroll: true });
    if (restored?.matches(".strip:focus-visible"))
      restored.scrollIntoView({ block: "nearest" });
  }
  get("spoken").textContent =
    scope(state) +
    ". " +
    get("answer").textContent +
    (connections ? " " + get("residual").textContent : "");
}

function edition() {
  return (pending ??= download().catch((error) => {
    pending = undefined;
    throw error;
  }));
}
const industries = get<HTMLDetailsElement>("industries");
async function compareIndustries() {
  if (!industries.open) return;
  get("compare-retry").hidden = true;
  const note = get("comparison-note");
  note.textContent = "Loading the nine industries…";
  try {
    data = await edition();
  } catch {
    note.textContent = "Couldn’t load and verify the other industries.";
    get("compare-retry").hidden = false;
    return;
  }
  if (requested !== current.state) {
    void show(requested);
    return;
  }
  const { producer, state } = current;
  note.textContent =
    state.year +
    " · " +
    (producer
      ? country(producer.code) +
        " · Value added abroad and the largest named foreign contribution per €100. * Output below €5bn."
      : "Average value added abroad per €100 and the country that leads most often among named foreign contributors. Each producer counts equally.") +
    " Rankings exclude the rest-of-world group.";
  get("comparison").innerHTML = across(data, state);
}
industries.ontoggle = compareIndustries;
get("compare-retry").onclick = () => {
  industries.querySelector("summary")!.focus();
  void compareIndustries();
};
get("comparison").onclick = (event) => {
  if (!(event.target instanceof Element)) return;
  const industry = event.target.closest("button")?.dataset.industry;
  if (!industry) return;
  update({ industry });
  input("industry").focus({ preventScroll: true });
  get("industry").closest(".tools")!.scrollIntoView();
};

async function show(next: State) {
  requested = next;
  clear();
  input("industry").value = next.industry;
  input("year").value = next.year;
  get("retry").hidden = true;
  const fallback = get("fallback");
  if (!data.accounts[next.year]?.[next.industry]) {
    // Apply local choices to the verified panel while the requested one loads.
    const { industry, year } = current.state;
    current = select(data, { ...next, industry, year });
    render();
    fallback.hidden = false;
    fallback.textContent = `Showing ${scope(current.state)} until ${scope(next)} is available.`;
    get("load").hidden = false;
    get("view-tools").hidden = true;
    const message = " Showing " + scope(current.state) + ".";
    get("status").textContent = "Loading " + scope(next) + "." + message;
    try {
      data = await edition();
    } catch {
      if (requested !== next) return;
      get("status").textContent =
        "Couldn’t load and verify " + scope(next) + "." + message;
      get("retry").hidden = false;
      return;
    }
    if (requested !== next) return;
  }
  fallback.hidden = true;
  get("load").hidden = true;
  get("view-tools").hidden = false;
  current = select(data, next);
  render();
  void compareIndustries();
}
function update(change: Partial<State>) {
  const next = parseState(parameters({ ...requested, ...change }));
  get("notice").hidden = true;
  nav.push("?" + parameters(next));
  void show(next);
}
for (const id of ["industry", "year", "producer", "origin", "pin", "order"]) {
  input(id).onchange = () => update({ [id]: input(id).value });
}
const cuts = document.querySelectorAll<HTMLButtonElement>("[data-cut]");
for (const button of cuts)
  button.onclick = () =>
    update({ cut: button.dataset.cut as State["cut"], part: "" });
const highlights =
  document.querySelectorAll<HTMLButtonElement>("[data-highlight]");
for (const button of highlights) {
  button.disabled = false;
  button.onclick = () => highlight(button.dataset.highlight as Part);
}
get("example").onclick = () => {
  update({ producer: "AT", pin: "ES", cut: "direct", part: "" });
  cuts[0].focus({ preventScroll: true });
  get("scope").scrollIntoView({ block: "start" });
  if (get("answer").getBoundingClientRect().bottom > window.innerHeight)
    get("fold-tools").scrollIntoView({ block: "start" });
};
function highlight(part: Part) {
  update({
    view: "fold",
    part: requested.view === "fold" && requested.part === part ? "" : part,
  });
}
for (const part of parts) {
  const button = get(part).closest("button")!;
  button.disabled = false;
  button.onclick = () => highlight(part);
}
get("skip-strips").onclick = () => input("producer").focus();
get("chart").onclick = (event) => {
  if (!(event.target instanceof Element)) return;
  const mark = event.target.closest<HTMLElement | SVGElement>(
    "[data-producer],[data-origin]",
  )?.dataset;
  if (mark?.producer)
    update({
      producer: requested.producer === mark.producer ? "" : mark.producer,
    });
  if (mark?.origin)
    update({
      origin: requested.origin === mark.origin ? "" : mark.origin,
      producer: requested.producer === mark.origin ? "" : requested.producer,
    });
};
get("link-table").onclick = (event) => {
  if (!(event.target instanceof Element)) return;
  const producer = event.target.closest("button")?.dataset.country;
  if (!producer) return;
  update({ producer });
  get("answer").focus({ preventScroll: true });
  get("question").scrollIntoView();
};
get("accounts").onclick = (event) => {
  if (!(event.target instanceof Element)) return;
  const { country, sort } = event.target.closest("button")?.dataset ?? {};
  if (country) {
    update({ producer: country });
    input("producer").focus({ preventScroll: true });
    input("producer").scrollIntoView({ block: "center" });
  }
  if (sort) {
    update({
      sort: sort as State["sort"],
      desc: requested.sort === sort ? !requested.desc : sort !== "country",
    });
  }
};
get("fold").onclick = () => update({ view: "fold" });
get("connections").onclick = () => update({ view: "connections" });
get("switch").onclick = () => {
  const view = current.state.view === "fold" ? "connections" : "fold";
  update({ view });
  get(view).focus({ preventScroll: true });
  get(view).closest(".tools")!.scrollIntoView();
};
get("reset").onclick = () => update(defaults);
get("retry").onclick = () => {
  input("industry").focus();
  void show(requested);
};
nav.bindSections();
function restore() {
  const params = new URLSearchParams(location.search);
  if (params.get("view") === "chords") params.set("view", "fold");
  const next = parseState(params);
  const stale = differentEdition(params, data.edition, digest);
  const changed = adjustedOptions(params, next);
  get("notice").hidden = !stale && !changed;
  get("notice").textContent = [
    stale
      ? "This link refers to a different edition. The current edition is shown."
      : "",
    changed ? "Some options are unavailable. Check the selection below." : "",
  ].join(" ");
  return show(next);
}
window.addEventListener("popstate", () => {
  if (nav.selectionChanged()) {
    nav.cancel();
    void restore();
  }
});
for (const el of document.querySelectorAll<HTMLElement>(".enhance"))
  el.hidden = false;
void restore();
document.body.dataset.ready = "true";
performance.mark("chart-ready");
