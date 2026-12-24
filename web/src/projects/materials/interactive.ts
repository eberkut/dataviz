import { createNavigation } from "../../lib/navigation";
import { bindViewTools } from "../../lib/view-tools";
import { materialsImage } from "./export";
import { dataset } from "./schema";
import {
  type Country,
  type Metal,
  type State,
  canZoom,
  firstYear,
  product,
  readState,
  writeState,
} from "./model";
import {
  headline,
  introduction,
  excavation,
  zoomPanel,
  finding,
  comparisonNote,
  breakdown,
  historyPlot,
  productTable,
  countryFocus,
  countryTable,
  names,
} from "./view";

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
function readSnapshot() {
  try {
    return dataset.parse(JSON.parse(get("snapshot").textContent!));
  } catch (cause) {
    get("view-static").textContent =
      "The interactive figures could not be verified. Only the starting example is available.";
    throw new Error("Invalid materials snapshot", { cause });
  }
}
const data = readSnapshot();
const digest = get("snapshot").dataset.sha256!;
const nav = createNavigation(history);
const slider = get<HTMLInputElement>("ore-year");
const country = get<HTMLSelectElement>("country");
const zoom = get<HTMLInputElement>("zoom");
const views = document.querySelectorAll<HTMLButtonElement>("[data-view]");
const ores = document.querySelectorAll<HTMLButtonElement>("[data-metal]");
let state: State;

function link() {
  const url = new URL(location.pathname, location.origin);
  const params = writeState(state);
  params.set("edition", data.edition);
  params.set("sha256", digest);
  url.search = params.toString();
  return url.href;
}
const clear = bindViewTools(link, () => materialsImage(data, state, digest));

function render(feedback = "") {
  clear();
  const { view, metal, year } = state;
  const eu = view === "products";
  get("question").textContent = headline(state);
  get("lead").innerHTML = introduction(data, state);
  get("ores").hidden = get("products").hidden = !eu;
  get("nation").hidden = get("countries").hidden = eu;
  for (const button of views)
    button.setAttribute("aria-pressed", String(view === button.dataset.view));
  slider.value = get("year-value").textContent = String(year);
  get("earlier-year").setAttribute("aria-disabled", String(year === firstYear));
  get("later-year").setAttribute(
    "aria-disabled",
    String(year === data.latestCommonYear),
  );
  if (eu) {
    for (const button of ores)
      button.setAttribute(
        "aria-pressed",
        String(metal === button.dataset.metal),
      );
    get("chart").innerHTML = excavation(data, state);
    get("magnify").hidden = !canZoom(metal);
    zoom.checked = state.zoom;
    get("detail").hidden = !state.zoom;
    if (state.zoom) get("detail").innerHTML = zoomPanel(data, state);
    get("finding").innerHTML = finding(data, state);
    const note = comparisonNote(data, state);
    get("comparison-note").hidden = !note;
    get("comparison-note").textContent = note;
    get("feedback").hidden = !feedback;
    get("feedback").textContent = feedback;
    get("predict").hidden =
      metal !== "copper" ||
      product(data, { year, metal: "iron" }).gap.t === null;
    get("share-title").textContent =
      "Share of the EU footprint for " + names[metal];
    get("breakdown").innerHTML = breakdown(product(data, state));
    get("history").innerHTML = historyPlot(data, state, true);
    get("product-table").innerHTML = productTable(data, state);
  } else {
    country.value = state.country;
    get("country-summary").innerHTML = countryFocus(data, state);
    get("country-chart").innerHTML = countryTable(data, state);
  }
  get("announce").textContent = eu
    ? [
        feedback,
        get("finding").textContent,
        get("comparison-note").textContent,
      ].join(" ")
    : get("country-summary").innerText;
}

function restore() {
  nav.cancel();
  const params = new URLSearchParams(location.search);
  state = readState(params, data);
  const stale =
    (params.has("edition") && params.get("edition") !== data.edition) ||
    (params.has("sha256") && params.get("sha256") !== digest);
  const actual = writeState(state);
  const adjusted = ["view", "year", "metal", "zoom", "country"].some(
    (key) => params.has(key) && params.get(key) !== actual.get(key),
  );
  const notice = get("notice");
  notice.hidden = !(stale || adjusted);
  notice.textContent = [
    stale
      ? "This link uses an older or unknown dataset. The figures here use the current edition."
      : "",
    adjusted
      ? "Some options in the link are unavailable. Check the selection below."
      : "",
  ].join(" ");
  render();
}
function update(change: Partial<State>, replace = false, feedback = "") {
  state = { ...state, ...change };
  get("notice").hidden = true;
  render(feedback);
  if (replace) nav.replace(link());
  else nav.push(link());
}
for (const button of views)
  button.onclick = () => {
    const view = button.dataset.view as State["view"];
    if (view !== state.view) update({ view });
  };
for (const button of ores)
  button.onclick = () => {
    const metal = button.dataset.metal as Metal;
    if (metal !== state.metal) update({ metal, zoom: false });
  };
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-guess]",
))
  button.onclick = () => {
    const guess =
      button.dataset.guess === "groups" ? "the three groups" : "construction";
    update({ metal: "iron" }, false, "You picked " + guess + ".");
    get("finding").focus({ preventScroll: true });
    get("chart").scrollIntoView({ block: "nearest" });
    get("comparison-note").scrollIntoView({ block: "nearest" });
    get("finding").scrollIntoView({ block: "nearest" });
  };
get("history").onchange = (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  update({ year: Number(target.value) }, true);
  get("history")
    .querySelector<HTMLInputElement>("input:checked")!
    .focus({ preventScroll: true });
};
country.onchange = () => update({ country: country.value as Country });
zoom.onchange = () => update({ zoom: zoom.checked });
slider.oninput = () => update({ year: slider.valueAsNumber }, true);
get("earlier-year").onclick = () => {
  if (state.year > firstYear) update({ year: state.year - 1 });
};
get("later-year").onclick = () => {
  if (state.year < data.latestCommonYear) update({ year: state.year + 1 });
};
get("reset").onclick = () => {
  update(readState(new URLSearchParams(), data));
  views[0].focus();
};
// Both source links stay within this selection. A native fragment change
// fires popstate and would otherwise discard a pending year change.
for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
  'a[href$="#sources"],a[href="#main"]',
)) {
  anchor.setAttribute("href", anchor.hash);
  anchor.onclick = (event) => {
    if (
      !nav.pendingUrl ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    nav.push(nav.pendingUrl + anchor.hash);
    const target = get(anchor.hash.slice(1));
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView();
  };
}
window.addEventListener("popstate", restore);
for (const el of document.querySelectorAll<HTMLElement>(".enhance"))
  el.hidden = false;
const retrieved = new Date(data.retrieved);
const nextCheck =
  retrieved.getUTCFullYear() + Number(retrieved.getUTCMonth() >= 10);
const due = Math.min(nextCheck, data.latestCommonYear + 3);
get("stale").hidden = Date.now() < Date.UTC(due, 11, 15);
restore();
document.body.dataset.ready = "true";
performance.mark("chart-ready");
