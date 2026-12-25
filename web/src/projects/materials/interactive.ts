import { createNavigation } from "../../lib/navigation";
import { bindViewTools } from "../../lib/view-tools";
import { materialsImage } from "./export";
import { parseSnapshot } from "./schema";
import {
  type Country,
  type Metal,
  type State,
  type Category,
  countries,
  firstYear,
  readState,
  ranked,
  writeState,
} from "./model";
import { exact } from "./format";
import { overview } from "./view";
import { historyPlot } from "./history";
import { countryFocus, countryTable } from "./national";
function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
function readSnapshot() {
  try {
    return parseSnapshot(JSON.parse(get("snapshot").textContent!));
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
const metalMenu = get<HTMLSelectElement>("metal");
const category = get<HTMLSelectElement>("category");
const views = document.querySelectorAll<HTMLButtonElement>("[data-view]");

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

const inspectHint = "Select a circle to see the figures for that ore and use.";

function render() {
  clear();
  const { view, metal, year } = state;
  const eu = view === "products";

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
    metalMenu.value = metal;
    category.value = state.category;
    const { intro, chart, table, details, goldShare } = overview(data, state);
    get("lead").innerHTML = intro;
    get("gold-share").textContent = goldShare;
    get("gold-share").closest("aside")!.hidden = goldShare === "—";
    get("gold-year").textContent = String(year);
    get("gold-link").hidden =
      metal === "gold" && state.category === "CPA_C31_32";
    get("chart").innerHTML = chart;
    get("inspection").textContent = inspectHint;
    get("product-table").innerHTML = table;
    get("by-ore").innerHTML = details;
    const expanded = get("history").querySelector("details")?.open;
    get("history").innerHTML = historyPlot(data, state);
    if (expanded) get("history").querySelector("details")!.open = true;
    // Read the same figures and qualifications without forcing layout.
    get("announce").textContent = [
      get("lead").textContent,
      get("history").querySelector("h2")!.textContent,
      get("history").querySelector("p")!.textContent,
    ].join(" ");
  } else {
    const name =
      state.country === "NL" ? "the Netherlands" : countries[state.country];
    get("lead").textContent =
      `The first circle counts all metal ores mined in ${name}, including exports. The second counts ore mined anywhere to meet demand in ${name}.`;
    country.value = state.country;
    get("contrast-country").textContent =
      state.country === "FR"
        ? "Compare with Sweden →"
        : "Compare with France →";
    get("country-summary").innerHTML = countryFocus(data, state);
    const { DE, RMC } = data.countries[year][state.country];
    const ratio = get("country-summary").querySelector(".ore-ratio");
    get("announce").textContent =
      `${countries[state.country]} · ${year} · Mined domestically: ${exact(DE, " tonnes")}. Mined for domestic demand: ${exact(RMC, " tonnes")}. ` +
      (ratio?.textContent ?? "");
    const ranking = get("country-chart");
    if (ranking.dataset.year !== String(year)) {
      const open = ranking.querySelector("details")?.open;
      ranking.innerHTML = countryTable(data, state);
      ranking.dataset.year = String(year);
      if (open) get<HTMLDetailsElement>("country-numbers").open = true;
    } else {
      for (const button of ranking.querySelectorAll<HTMLButtonElement>(
        "button[data-country]",
      ))
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.country === state.country),
        );
      for (const row of ranking.querySelectorAll<HTMLTableRowElement>(
        "tr[data-code]",
      ))
        row.classList.toggle("selected", row.dataset.code === state.country);
    }
  }
}
function restore() {
  nav.cancel();
  const params = new URLSearchParams(location.search);
  const restored = readState(params, data);
  // A shared URL describes only the visible view. Keep the other view in this tab.
  if (state) {
    if (restored.view === "products") restored.country = state.country;
    else {
      restored.metal = state.metal;
      restored.category = state.category;
    }
  }
  state = restored;
  const stale =
    (params.has("edition") && params.get("edition") !== data.edition) ||
    (params.has("sha256") && params.get("sha256") !== digest);
  const actual = writeState(state);
  // Shared URLs omit the default category, but explicit construction links are valid.
  if (state.view === "products") actual.set("category", state.category);
  const adjusted = ["view", "year", "metal", "category", "country"].some(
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
function update(change: Partial<State>, replace = false) {
  state = { ...state, ...change };
  get("notice").hidden = true;
  render();
  if (replace) nav.replace(link());
  else nav.push(link());
}
for (const button of views)
  button.onclick = () => {
    const view = button.dataset.view as State["view"];
    if (view !== state.view) update({ view });
  };
get("gold-link").onclick = () => {
  update({ metal: "gold", category: "CPA_C31_32" });
  metalMenu.focus({ preventScroll: true });
  metalMenu.scrollIntoView({ block: "start" });
};
function showHistory(metal: Metal, year: number, category: Category) {
  update({ metal, year, category });
  get("history").querySelector("h2")!.focus({ preventScroll: true });
  get("history").scrollIntoView({ block: "start" });
}
document
  .getElementById("mining-link")
  ?.addEventListener("click", () => showHistory("uranium", 2020, "CPA_B"));
get("silver-link").onclick = () => {
  const year = data.latestCommonYear;
  showHistory("silver", year, ranked(data, { metal: "silver", year })[0].code);
};
metalMenu.onchange = () => update({ metal: metalMenu.value as Metal });
category.onchange = () => update({ category: category.value as Category });
const chart = get("chart");
function inspect(event: Event) {
  const dot =
    event.target instanceof Element && event.target.closest("button[data-ore]");
  if (!dot) {
    clearInspection();
    return;
  }
  if (dot.classList.contains("inspected")) return;
  clearInspection();
  dot.classList.add("inspected");
  const column = dot.getAttribute("data-ore");
  for (const cell of chart.querySelectorAll(`[data-ore="${column}"]`))
    cell.classList.add("traced");
  const label = dot.getAttribute("aria-label")!;
  const readout = get("inspection");
  if (readout.textContent !== label) readout.textContent = label;
}
function clearInspection() {
  const last = chart.querySelector(".inspected");
  if (!last) return;
  last.classList.remove("inspected");
  for (const cell of chart.querySelectorAll(".traced"))
    cell.classList.remove("traced");
  get("inspection").textContent = inspectHint;
}
// Sorting after selection can put a different circle under a stationary pointer.
chart.addEventListener("pointermove", inspect);
chart.addEventListener("pointerleave", clearInspection);
chart.addEventListener("focusout", clearInspection);
chart.addEventListener("focusin", inspect);
chart.onkeydown = (event) => {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement) || !target.dataset.ore) return;
  const rows = Array.from(chart.querySelectorAll(".dots"));
  const r = rows.indexOf(target.parentElement!);
  const c = Array.from(target.parentElement!.children).indexOf(target);
  const next = (
    {
      ArrowUp: [r - 1, c],
      ArrowDown: [r + 1, c],
      ArrowLeft: [r, c - 1],
      ArrowRight: [r, c + 1],
    } as Record<string, number[]>
  )[event.key];
  if (!Array.isArray(next)) return;
  event.preventDefault();
  const button = rows[next[0]]?.children[next[1]] as
    HTMLButtonElement | undefined;
  if (button) {
    target.tabIndex = -1;
    button.tabIndex = 0;
    button.focus();
  }
};
chart.onclick = (event) => {
  const leader =
    event.target instanceof HTMLButtonElement && event.target.dataset.leader;
  if (leader) {
    const metal = leader as Metal;
    update({
      metal,
      category: ranked(data, { metal, year: state.year })[0].code,
    });
    chart
      .querySelector<HTMLButtonElement>(".use")!
      .focus({ preventScroll: true });
    get("lead").scrollIntoView({ block: "start" });
    return;
  }
  const target =
    event.target instanceof Element &&
    event.target.closest<HTMLButtonElement>("button[data-use]");
  if (!target) return;
  const use = target.dataset.use as Category;
  const ore = target.dataset.ore as Metal | undefined;
  update({ category: use, metal: ore ?? state.metal });
  const next = chart.querySelector<HTMLButtonElement>(
    (ore ? '[data-ore="' + ore + '"]' : ".use") + '[data-use="' + use + '"]',
  )!;
  // Keyboard activation can move a low-ranked use to the first row.
  next.focus({ preventScroll: event.detail !== 0 });
  if (!ore && event.detail) get("history").scrollIntoView({ block: "nearest" });
};
get("history").onclick = (event) => {
  const plot =
    event.target instanceof Element && event.target.closest("svg.shares");
  if (!plot) return;
  const { left, width } = plot.getBoundingClientRect();
  const inputs = get("history").querySelectorAll<HTMLInputElement>("input");
  const i = Math.floor(((event.clientX - left) * inputs.length) / width);
  const input = inputs[Math.max(0, Math.min(i, inputs.length - 1))];
  input.focus({ preventScroll: true });
  input.click();
};
get("history").onchange = (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  update({ year: Number(target.value) }, true);
  get("history")
    .querySelector<HTMLInputElement>("input:checked")!
    .focus({ preventScroll: true });
};
get("compare-countries").onclick = () => {
  update({ view: "countries" });
  country.focus({ preventScroll: true });
  get("question").scrollIntoView({ block: "start" });
};
get("contrast-country").onclick = () => {
  update({ country: state.country === "FR" ? "SE" : "FR" });
  get("country-summary").scrollIntoView({ block: "nearest" });
};
get("country-chart").onclick = (event) => {
  const button =
    event.target instanceof Element &&
    event.target.closest<HTMLButtonElement>("button[data-country]");
  if (!button) return;
  const code = button.dataset.country;
  if (!code || !Object.hasOwn(countries, code)) return;
  update({ country: code as Country });
  button.focus({ preventScroll: true });
  if (
    event.detail &&
    get("country-summary").querySelector("dl")!.getBoundingClientRect().top < 0
  ) {
    country.focus({ preventScroll: true });
    country.scrollIntoView({ block: "start" });
  }
};
country.onchange = () => update({ country: country.value as Country });

slider.onchange = nav.flush;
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
nav.bindSections();
window.addEventListener("popstate", () => {
  if (nav.selectionChanged()) restore();
});
for (const el of document.querySelectorAll<HTMLElement>(".enhance"))
  el.hidden = false;
// A recheck with identical observations keeps the original download date.
get("stale").hidden = Date.now() < Date.UTC(data.latestCommonYear + 3, 11, 15);
restore();
get<HTMLFieldSetElement>("chart").disabled = false;
document.body.dataset.ready = "true";
performance.mark("chart-ready");
