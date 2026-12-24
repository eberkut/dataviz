import { createNavigation } from "../../lib/navigation";
import { imageUrl, shareView } from "../../lib/download";
import {
  readState,
  writeState,
  edition,
  clock,
  departures,
  study,
  type Coverage,
  type Day,
  type State,
  type Study,
} from "./model";
import { loadSite, siteLabel, type Site } from "./stations";
import { completeDays, supportFor } from "./search";
import { weatherImage } from "./export";
import {
  answer,
  dayField,
  rainContext,
  introduction,
  curve,
  period,
  scenario,
  dayDetail,
  pickDay,
  earlierDay,
  calendar,
  weeks,
  quality,
  qualityNote,
  benefit,
  explainBest,
  pair,
  dayLabel,
} from "./view";

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const openingLead = el("intro").textContent;
const digest = el("weather-root").dataset.sha256!;
const expanded =
  document.getElementById("weather-root")!.dataset.expanded === "true";
const opening: Site = JSON.parse(
  document.getElementById("weather-root")!.dataset.opening!,
);
let sites: Site[] = expanded
  ? [opening]
  : JSON.parse(el("weather-root").dataset.examples!);
let ids = sites.map((site) => site.id);
const picker = el<HTMLDetailsElement>("find-station");
let compareMode = false;
let refresh: ((compare: boolean) => void) | undefined;
let pendingIndex: ReturnType<typeof loadDirectory> | undefined;

async function loadDirectory() {
  const module = await import("./finder");
  const { rows, excluded } = await module.directory(digest, expanded);
  if (rows[0]?.sha256 !== opening.sha256 || rows[0]?.id !== opening.id)
    throw Error("Stale station index");
  sites = rows;
  ids = sites.map((site) => site.id);
  return { module, rows, excluded };
}
function getDirectory() {
  return (pendingIndex ??= loadDirectory().catch((error: unknown) => {
    pendingIndex = undefined;
    throw error;
  }));
}
const summary = picker.querySelector("summary")!;
const normalTitle = summary.textContent;
async function openPicker() {
  summary.textContent = compareMode
    ? "Chercher une deuxième station"
    : normalTitle;
  el("retry-index").hidden = true;
  if (!refresh) el("finder-status").textContent = "Chargement des stations…";
  try {
    const { module, rows, excluded } = await getDirectory();
    refresh ??= module.finder(
      rows,
      excluded,
      () => state,
      (id, compare) => {
        picker.open = false;
        update(compare ? { compare: id } : { station: id });
        const target = el(compare ? "comparison" : "customize");
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      },
    );
    refresh(compareMode);
  } catch {
    el("finder-status").textContent =
      "Impossible de charger la liste des stations.";
    el("retry-index").hidden = false;
  }
}
picker.ontoggle = () => {
  if (picker.open) void openPicker();
  else {
    compareMode = false;
    summary.textContent = normalTitle;
  }
};
el("retry-index").onclick = openPicker;
el("find-other").onclick = () => {
  compareMode = true;
  if (picker.open) void openPicker();
  picker.open = true;
  input("query").focus();
  picker.scrollIntoView();
};
el("clear-other").onclick = () => update({ compare: null });
el("pair").onchange = (event) => {
  if (event.target instanceof HTMLSelectElement) {
    update({ selected: event.target.value });
    select("paired-date").focus({ preventScroll: true });
  }
};

const initial = readState(new URLSearchParams(), ids);
const nav = createNavigation(history);
const cache = new Map<string, Uint8Array>();
const fallback =
  Array.from(el("period").children, (node) => node.textContent).join(" · ") +
  " · " +
  Array.from(el("answer").children, (node) =>
    Array.from(node.children, (child) => child.textContent)
      .filter(Boolean)
      .join(" "),
  ).join(" · ");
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

async function restore() {
  nav.cancel();
  const firstView = generation === 0;
  const params = new URLSearchParams(location.search);
  el("retry").onclick = () => render();
  if (
    expanded &&
    ((params.has("station") && params.get("station") !== opening.id) ||
      params.has("comparer")) &&
    sites.length === 1
  ) {
    const token = ++generation;
    controls(readState(params, ids), true);
    el("results").hidden = el("jours").hidden = true;
    el("intro").textContent = introduction;
    document.body.dataset.ready = "false";
    el("quality").textContent = "";
    el("problem").hidden = true;
    el("loading").textContent = "Vérification de la station…";
    try {
      await getDirectory();
    } catch {
      if (token !== generation) return;
      el("problem").hidden = false;
      el("loading").textContent = "";
      el("retry").onclick = () => restore();
      return;
    }
    if (token !== generation) return;
  }
  const obsolete = params.has("edition") && params.get("edition") !== edition;
  state = obsolete ? initial : readState(params, ids);
  const unknown =
    (params.has("station") && params.get("station") !== state.station) ||
    (params.has("comparer") && params.get("comparer") !== state.compare);
  const revised = params.has("revision") && params.get("revision") !== digest;
  const canonical = writeState(state);
  const adjusted = [
    "date",
    "jours",
    "duree",
    "depart",
    "flex",
    "jour",
    "retard",
  ].some((key) => params.has(key) && params.get(key) !== canonical.get(key));
  el("notice").hidden = !obsolete && !unknown && !revised && !adjusted;
  el("notice").textContent = obsolete
    ? "Édition indisponible. Exemple de 2006 à 2025."
    : [
        revised &&
          "Les données diffèrent de celles du lien. Les résultats utilisent la version actuelle.",
        unknown && "Station indisponible. Vérifiez la sélection affichée.",
        adjusted &&
          "Certains réglages du lien ont été ajustés. Vérifiez les dates et les horaires.",
      ]
        .filter(Boolean)
        .join(" ");
  render(firstView);
}
function viewUrl(selection: State) {
  const params = writeState(selection);
  params.set("revision", digest);
  return "?" + params;
}
function update(change: Partial<State>, continuous = false) {
  const next = { ...state, ...change };
  const normalized = readState(writeState(next), ids);
  const url = viewUrl(normalized);
  if (url === viewUrl(state) && el("notice").hidden && !el("results").hidden)
    return;
  el("retry").onclick = () => render();
  state = normalized;
  if (continuous) nav.replace(url);
  else nav.push(url);
  el("notice").hidden = true;
  render();
}
function controls(selection = state, restoring = false) {
  for (const element of document.querySelectorAll<HTMLSelectElement>(
    "#choices select",
  ))
    element.disabled = restoring;
  picker.hidden =
    el("comparison").hidden =
    el("compare-link").hidden =
      restoring;
  const [month, date] = selection.date.split("-").map(Number);
  const last = new Date(Date.UTC(2008, month, 0)).getUTCDate();
  for (const opt of select("date").options)
    opt.disabled = Number(opt.value) > last;
  for (const opt of select("compare").options)
    opt.disabled = opt.value === selection.station;
  for (const [id, value] of Object.entries({
    month,
    date,
    station: selection.station,
    compare: selection.compare ?? "",
    days: selection.days,
    duration: selection.duration,
    flex: selection.flex,
  }))
    select(id).value = String(value);
  const start = input("departure");
  start.max = String(1080 - selection.duration);
  start.value = String(selection.departure);
  start.setAttribute("aria-valuetext", clock(selection.departure));

  input("earlier").disabled = selection.departure === 540;
  input("later-step").disabled = start.value === start.max;
  input("later").checked = selection.later;
  input("later").disabled = selection.flex === "any" || !selection.flex;
}

// A sparse site may have no qualifying week anywhere in the year.
let suggestionSite = "";
const periods = new Map<string, Coverage>();

function suggestPeriod(site: Site) {
  const button = el("broaden");
  const key = [site.id, state.date, state.days].join("/");
  if (button.dataset.period === key) return;
  button.dataset.period = key;
  if (suggestionSite !== site.id) {
    periods.clear();
    suggestionSite = site.id;
  }
  const candidate = { ...site, days: completeDays(cache.get(site.id)!) };
  function offer(date: string, days: 1 | 7) {
    const period = { date, days };
    const key = date + "/" + days;
    let support = periods.get(key);
    if (!support) {
      support = supportFor(period)(candidate);
      periods.set(key, support);
    }
    const { eligible, complete, total } = support;
    if (!eligible) return false;
    const start = dayLabel("2008-" + date).slice(0, -5);
    button.textContent = `Voir ${days === 7 ? "la semaine du" : "le"} ${start} (${complete} journées complètes sur ${total})`;
    button.onclick = () => {
      update({ ...period, selected: null });
      el("score-title").focus();
    };
    button.hidden = false;
    return true;
  }
  // Keep leap day inside the suggested week when observations allow it.
  if (state.date === "02-29" && offer("02-26", 7)) return;
  const start = Date.parse("2008-" + state.date);
  for (const days of [state.days, state.days === 7 ? 1 : 7] as const) {
    for (let distance = 0; distance <= 183; distance++) {
      for (const offset of distance ? [distance, -distance] : [0]) {
        const date = new Date(start + offset * 86400000)
          .toISOString()
          .slice(5, 10);
        if (offer(date, days)) return;
      }
    }
  }
  button.hidden = true;
}

function display(site: Site, r: Study) {
  const day = pickDay(r, state);
  const ok = r.coverage.eligible;
  el("intro").textContent =
    site.id === opening.id &&
    state.date === initial.date &&
    state.days === initial.days &&
    state.duration === initial.duration &&
    state.departure === initial.departure &&
    state.flex === initial.flex &&
    state.later === initial.later
      ? openingLead
      : introduction;
  el("rain-context").textContent = rainContext(r);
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
  el("compare-label").textContent = expanded
    ? siteLabel(site)
    : "Comparer " + siteLabel(site) + " avec";
  el("answer").innerHTML = answer(state, r);
  el("quality").textContent = siteLabel(site) + " · " + quality(r);
  el("quality-link").textContent = qualityNote(r);
  el("supported").hidden = !ok;
  el("png").hidden = el("svg").hidden = !ok;
  el("tools").hidden = false;
  el("sparse").hidden = ok;
  if (!ok) suggestPeriod(site);
  if (ok) {
    el("day-field").innerHTML = dayField(state, r, day);
    el("day-field").inert = false;
    el("time").textContent =
      clock(state.departure) +
      " · " +
      r.counts.fixed +
      " sur " +
      r.coverage.complete +
      " jours";
    el("curve").innerHTML = curve(state, r);
    el("margin-key").hidden = r.best.from === r.best.until;
    el("explain").innerHTML = explainBest(state, r);
    el("gain").textContent = benefit(state, r);
    // Link the gain to a day that could only be recovered by leaving earlier.
    const early = earlierDay(r, state);
    const jump = el("see-day");
    jump.hidden = !early || state.flex === "any";
    if (early) {
      jump.textContent = `Le ${dayLabel(early.date)}, partir à ${clock(early.flex!)} aurait permis d’éviter la pluie`;
      jump.onclick = () => inspectDate(early.date);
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
      ? "Déjà au meilleur horaire"
      : "Essayer un départ à " + clock(r.best.start);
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
    " · " +
    state.duration / 60 +
    " h de marche · " +
    departures(state)[1];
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
  function shortcut(id: string, label: string, matches: Day[]) {
    const button = el(id);
    button.hidden = !matches.length;
    if (!matches.length) return;
    const target = matches.find((d) => d.date > day.date) ?? matches[0];
    button.textContent = `${label} · ${dayLabel(target.date)}`;
    button.onclick = () => {
      update({ selected: target.date });
      el("detail").focus();
      el("detail").scrollIntoView({ block: "center" });
    };
  }
  shortcut(
    "shifted",
    "Voir un départ décalé dans la marge",
    r.rows.filter((d) => !d.fixed && d.flex !== null),
  );
  shortcut(
    "excluded",
    "Voir une journée écartée",
    r.rows.filter((d) => !d.complete),
  );
  function showHistory() {
    el("chronology").innerHTML = archive.open
      ? periods.map((w) => calendar(w.rows, state, null, w.label)).join("")
      : "";
  }
  archive.ontoggle = showHistory;
  showHistory();
}
async function render(firstView = false) {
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
  for (const id of cache.keys())
    if (id !== site.id && id !== second?.id) cache.delete(id);
  if (picker.open) refresh?.(compareMode);
  el("clear-other").hidden = !second;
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
      el("intro").textContent = introduction;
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
  if (firstView && location.search && location.hash === "#jours")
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
    image = () =>
      weatherImage(
        { retrieved: el("weather-root").dataset.retrieved!, digest },
        site,
        state,
        result,
        day,
        other,
      );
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
el("retry").onclick = el("retry-pair").onclick = () => render();
el("reset").onclick = () => update(initial);
function inspectDate(date: string) {
  update({ selected: date });
  el("jours").focus({ preventScroll: true });
  el("jours").scrollIntoView({ block: "start" });
}
const field = el("day-field");
field.onclick = (event) => {
  const date = (event.target as Element).closest("button")?.dataset.date;
  if (date) inspectDate(date);
};
field.onkeydown = (event) => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  const marks = Array.from(field.querySelectorAll("button"));
  const { key, target } = event;
  let next: HTMLButtonElement | undefined;
  if (key === "Home") next = marks[0];
  else if (key === "End") next = marks.at(-1);
  else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) {
    // At narrow widths each year becomes a column. Follow the rendered grid,
    // including the short final week when the period crosses New Year.
    const vertical = key === "ArrowUp" || key === "ArrowDown";
    const axis = vertical ? "offsetTop" : "offsetLeft";
    const cross = vertical ? "offsetLeft" : "offsetTop";
    const direction = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
    let nearest = Infinity;
    for (const mark of marks) {
      if (mark[cross] !== target[cross]) continue;
      const distance = (mark[axis] - target[axis]) * direction;
      if (distance > 0 && distance < nearest) {
        next = mark;
        nearest = distance;
      }
    }
  } else return;
  event.preventDefault();
  if (next) {
    event.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }
};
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
  const url = new URL(viewUrl(state), location.href).href;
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
el("customize").hidden = false;
restore();
