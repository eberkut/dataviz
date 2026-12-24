import { createNavigation } from "../src/lib/navigation";
import { imageUrl, shareView } from "../src/lib/download";
import {
  readState,
  writeState,
  edition,
  clock,
  departures,
  study,
  type Day,
  type State,
  type Study,
} from "../src/projects/weather/model";
import {
  loadSite,
  sites,
  siteLabel,
  type Site,
} from "../src/projects/weather/stations";
import { weatherImage } from "../src/projects/weather/export";
import {
  answer,
  curve,
  period,
  scenario,
  dayDetail,
  pickDay,
  calendar,
  weeks,
  quality,
  benefit,
  explainBest,
  pair,
  dayLabel,
} from "./view";

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const ids = sites.map((site) => site.id);
const initial = readState(new URLSearchParams(), ids);
const nav = createNavigation(history);
const cache = new Map<string, Uint8Array>();
const fallback =
  el("period").textContent +
  " · " +
  Array.from(el("answer").children, (node) => node.textContent?.trim()).join(
    " · ",
  );
const link = el<HTMLAnchorElement>("download");
let state = initial;
let pending:
  | { id: string; controller: AbortController; data: Promise<Uint8Array> }
  | undefined;

function requestSite(site: Site) {
  if (pending?.id === site.id) return pending.data;
  const controller = new AbortController();
  const data = loadSite(site, controller.signal).finally(() => {
    if (pending?.controller === controller) pending = undefined;
  });
  pending = { id: site.id, controller, data };
  return data;
}
let generation = 0;
let image: (() => string) | undefined;

function restore() {
  nav.cancel();
  const params = new URLSearchParams(location.search);
  const obsolete = params.has("edition") && params.get("edition") !== edition;
  state = obsolete ? initial : readState(params, ids);
  const unknown =
    (params.has("station") && params.get("station") !== state.station) ||
    (params.has("comparer") && params.get("comparer") !== state.compare);
  el("notice").hidden = !obsolete && !unknown;
  el("notice").textContent = obsolete
    ? "Édition indisponible. Exemple de 2006 à 2025."
    : "Station indisponible. Vérifiez la sélection affichée.";
  render();
}
function update(change: Partial<State>, continuous = false) {
  const next = { ...state, ...change };
  const normalized = readState(writeState(next), ids);
  const url = "?" + writeState(normalized);
  if (url === "?" + writeState(state) && el("notice").hidden) return;
  state = normalized;
  if (continuous) nav.replace(url);
  else nav.push(url);
  el("notice").hidden = true;
  render();
}
function controls() {
  const [month, date] = state.date.split("-").map(Number);
  const last = new Date(Date.UTC(2008, month, 0)).getUTCDate();
  for (const opt of select("date").options)
    opt.disabled = Number(opt.value) > last;
  for (const opt of select("compare").options)
    opt.disabled = opt.value === state.station;
  for (const [id, value] of Object.entries({
    month,
    date,
    station: state.station,
    compare: state.compare ?? "",
    days: state.days,
    duration: state.duration,
    flex: state.flex,
  }))
    select(id).value = String(value);
  const start = input("departure");
  start.max = String(1080 - state.duration);
  start.value = String(state.departure);
  start.setAttribute("aria-valuetext", clock(state.departure));

  input("earlier").disabled = state.departure === 540;
  input("later-step").disabled = start.value === start.max;
  input("later").checked = state.later;
  input("later").disabled = state.flex === "any" || !state.flex;
}

function display(site: Site, r: Study) {
  const day = pickDay(r, state);
  const ok = r.coverage.eligible;
  el("period").innerHTML = period(site, state, r);
  el("scenario").textContent = scenario(state);
  el("position").hidden = site.station === site.id;
  el("position").textContent =
    site.station === site.id
      ? ""
      : "La station a déménagé. Seuls les relevés de cet emplacement du " +
        dayLabel(site.start) +
        " au " +
        dayLabel(site.end) +
        " sont retenus.";
  el("compare-label").textContent = "Comparer " + siteLabel(site) + " avec";
  el("answer").innerHTML = answer(state, r);
  el("quality").textContent = siteLabel(site) + " · " + quality(r);
  el("quality-link").textContent = r.provisional
    ? "Relevés de premier niveau inclus"
    : "Qualité des relevés";
  el("supported").hidden = !ok;
  el("png").hidden = el("svg").hidden = !ok;
  el("tools").hidden = false;
  el("sparse").hidden = ok || state.date !== "02-29";
  if (ok) {
    el("time").textContent =
      clock(state.departure) +
      " · " +
      r.counts.fixed +
      " sur " +
      r.coverage.complete +
      " jours";
    el("curve").innerHTML = curve(state, r);
    el("explain").innerHTML = explainBest(state, r);
    el("gain").textContent = benefit(state, r);
    // Link the gain to a day that could only be recovered by leaving earlier.
    const recovered = r.rows.filter((d) => d.flex !== null && d.later === null);
    const early =
      recovered.find((d) => d.starts.at(-1)! < state.departure) ?? recovered[0];
    const jump = el("see-day");
    jump.hidden = !early || state.flex === "any";
    if (early) {
      jump.textContent = "Voir le " + dayLabel(early.date);
      jump.onclick = () => {
        update({ selected: early.date });
        el("jours").focus({ preventScroll: true });
        el("jours").scrollIntoView({ block: "start" });
      };
    }
    el("margin-result").textContent =
      departures(state)[1] +
      " · " +
      r.counts.flex +
      " sur " +
      r.coverage.complete +
      " jours.";
    el("best").hidden = !r.best.count;
    const atBest = state.departure === r.best.start;
    el("best").textContent = atBest
      ? "Horaire sélectionné"
      : "Essayer " + clock(r.best.start);
    el("best").setAttribute("aria-disabled", String(atBest));
    el("best").onclick = () => {
      if (!atBest) update({ departure: r.best.start });
    };
  }
  showDays(site, r, day);
  for (const id of ["results", "jours", "inspect", "adjust", "freedom"])
    el(id).hidden = false;
  el("loading").textContent = "";
  return day;
}
function showDays(site: Site, r: Study, day: Day) {
  el("day-context").textContent =
    siteLabel(site) +
    " · Départ souhaité à " +
    clock(state.departure) +
    " (trait noir) · " +
    state.duration / 60 +
    " h de marche · " +
    departures(state)[1];
  const examples =
    state.station === initial.station &&
    state.date === initial.date &&
    state.days === 7 &&
    state.duration === 180;
  el("examples").hidden = !examples;
  const periods = weeks(r, state);
  const index = periods.findIndex((period) => period.rows.includes(day));
  const rows = periods[index].rows;
  const year = select("year");
  if (
    year.length !== periods.length ||
    year.options[0]?.text !== periods[0].label
  )
    year.replaceChildren(...periods.map((period) => new Option(period.label)));
  year.selectedIndex = index;
  function choosePeriod(i: number) {
    const target = periods[i]?.rows;
    if (target)
      update({
        selected: target[Math.min(rows.indexOf(day), target.length - 1)].date,
      });
  }
  year.onchange = () => choosePeriod(year.selectedIndex);
  input("previous").disabled = index === 0;
  input("next").disabled = index === periods.length - 1;
  el("previous").onclick = () => choosePeriod(index - 1);
  el("next").onclick = () => choosePeriod(index + 1);
  el("detail").innerHTML = dayDetail(day, state);
  el("outside").hidden = day.any === null || day.flex !== null;
  const picker = el("calendar");
  picker.inert = false;
  picker.hidden = state.days === 1;
  const focused = picker.contains(document.activeElement);
  picker.innerHTML = calendar(rows, state, day);
  if (focused)
    picker
      .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  const archive = el<HTMLDetailsElement>("history");
  function showHistory() {
    el("chronology").innerHTML = archive.open
      ? periods.map((w) => calendar(w.rows, state, null, w.label)).join("")
      : "";
  }
  archive.ontoggle = showHistory;
  showHistory();
}
async function render() {
  const token = ++generation;
  image = undefined;
  controls();
  link.hidden =
    input("link").hidden =
    el("problem").hidden =
    el("fallback").hidden =
      true;
  link.removeAttribute("href");
  el("message").textContent = "";
  const site = sites.find((s) => s.id === state.station)!;
  const second = sites.find((s) => s.id === state.compare);
  const needed = cache.has(site.id) ? second : site;
  if (pending && pending.id !== needed?.id) {
    pending.controller.abort();
    pending = undefined;
  }
  const keepExample = token === 1 && location.search === "";
  el("pair-hint").hidden = !!second;
  el("pair").textContent = "";
  if (!keepExample) el("quality").textContent = "";
  el("scenario").textContent = "";
  el("compare-label").textContent = "Comparer avec";
  el("retry-pair").hidden = true;
  if (!cache.has(site.id)) {
    document.body.dataset.ready = "false";
    if (!keepExample) {
      el("loading").textContent = "Vérification des relevés…";
      el("results").hidden = el("jours").hidden = true;
    }
    try {
      const data = await requestSite(site);
      if (token !== generation) return;
      cache.set(site.id, data);
    } catch {
      if (token !== generation) return;
      el("loading").textContent = "";
      el("problem").hidden = false;
      el("fallback").hidden = keepExample;
      el("fallback").textContent = "Exemple initial · " + fallback;
      return;
    }
  }
  const result = study(cache.get(site.id)!, state);
  const day = display(site, result);
  // A deep link hides the static example while its observations load.
  // The browser may have tried to reach the fragment while it was hidden.
  if (
    token === 1 &&
    location.search &&
    location.hash === "#jours" &&
    window.scrollY === 0
  )
    el("jours").scrollIntoView();

  if (second && !cache.has(second.id)) {
    document.body.dataset.ready = "false";
    el("pair").textContent =
      "Vérification des relevés de " + siteLabel(second) + "…";
    el("png").hidden = el("svg").hidden = true;
    try {
      const data = await requestSite(second);
      if (token !== generation) return;
      cache.set(second.id, data);
    } catch {
      if (token !== generation) return;
      el("pair").textContent =
        "Impossible de vérifier les relevés de " +
        siteLabel(second) +
        ". Les résultats de " +
        siteLabel(site) +
        " restent disponibles.";
      el("retry-pair").hidden = false;
      return;
    }
  }
  const other = second
    ? { site: second, result: study(cache.get(second.id)!, state) }
    : undefined;
  if (other)
    el("pair").innerHTML = pair(site, result, other.site, other.result, state);
  if (result.coverage.eligible) {
    el("png").hidden = el("svg").hidden = false;
    image = () => weatherImage(site, state, result, day, other);
  }
  document.body.dataset.ready = "true";
  if (!performance.getEntriesByName("chart-ready").length)
    performance.mark("chart-ready");
}

select("station").onchange = () => update({ station: select("station").value });
select("compare").onchange = () =>
  update({ compare: select("compare").value || null });
select("month").onchange = select("date").onchange = () => {
  const month = Number(select("month").value);
  const d = Math.min(
    Number(select("date").value),
    new Date(Date.UTC(2008, month, 0)).getUTCDate(),
  );
  update({ date: [month, d].map((n) => String(n).padStart(2, "0")).join("-") });
};
select("days").onchange = () =>
  update({ days: select("days").value === "1" ? 1 : 7 });
select("duration").onchange = () =>
  update({ duration: Number(select("duration").value) });
select("flex").onchange = () => {
  const flex = select("flex").value;
  update({
    flex: flex === "any" ? flex : Number(flex),
    later: state.later && flex !== "0",
  });
};
input("later").onchange = () => update({ later: input("later").checked });
input("departure").oninput = () =>
  update({ departure: input("departure").valueAsNumber }, true);
el("earlier").onclick = () => update({ departure: state.departure - 6 });
el("later-step").onclick = () => update({ departure: state.departure + 6 });
el("curve").onclick = (e) => {
  const rect = el("curve").firstElementChild!.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.x) / rect.width));
  update({
    departure: 540 + 6 * Math.round((ratio * (540 - state.duration)) / 6),
  });
};
el("broaden").onclick = () => update({ date: "02-26", days: 7 });
el("retry").onclick = el("retry-pair").onclick = () => render();
el("reset").onclick = () => update(initial);
el("early-example").onclick = () => update({ selected: "2008-01-15" });
el("only-example").onclick = () => update({ selected: "2023-01-16" });
el("calendar").onclick = (e) => {
  const date = (e.target as Element).closest("button")?.dataset.date;
  if (date) update({ selected: date });
};
el("quality-link").onclick = () => {
  el<HTMLDetailsElement>("checks").open = true;
};
el("calendar").onkeydown = (event) => {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  const button = (event.target as HTMLElement).closest("button");
  const adjacent =
    event.key === "ArrowUp"
      ? button?.previousElementSibling
      : button?.nextElementSibling;
  if (adjacent instanceof HTMLButtonElement) {
    adjacent.focus({ preventScroll: true });
    adjacent.scrollIntoView({ block: "nearest" });
    adjacent.click();
  }
};
el("share").onclick = async () => {
  const token = generation;
  const url = new URL("?" + writeState(state), location.href).href;
  try {
    const copied = await shareView(url);
    if (token === generation && copied)
      el("message").textContent = "Lien copié.";
  } catch (error) {
    if (
      token !== generation ||
      (error instanceof DOMException && error.name === "AbortError")
    )
      return;
    input("link").value = url;
    input("link").hidden = false;
    input("link").select();
  }
};
for (const format of ["png", "svg"] as const)
  el(format).onclick = async () => {
    if (!image) return;
    const token = generation;
    try {
      const url = await imageUrl(image(), format);
      if (token !== generation) return;
      link.href = url;
      link.download = "dehors-" + state.station + "." + format;
      link.textContent = "Télécharger le " + format.toUpperCase();
      link.hidden = false;
      link.click();
    } catch {
      if (token === generation)
        el("message").textContent =
          "Téléchargement impossible. Essayez l’autre format.";
    }
  };
// A fragment change fires popstate. Preserve a slider movement still waiting
// for its history write when the reader follows an in-page link.
document.addEventListener("click", (event) => {
  const pendingUrl = nav.pendingUrl;
  if (
    !pendingUrl ||
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const anchor = (event.target as Element).closest<HTMLAnchorElement>(
    'a[href^="#"]',
  );
  if (!anchor) return;
  const target = document.getElementById(anchor.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  nav.push(pendingUrl + anchor.hash);
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView();
});
addEventListener("popstate", restore);
el("customize").hidden =
  el("comparison").hidden =
  el("compare-link").hidden =
    false;
restore();
