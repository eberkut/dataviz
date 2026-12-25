import { basePath } from "../../lib/base";
import { siteLabel, validateSite } from "./stations";
import type { State, Study } from "./model";
import {
  distance,
  normalize,
  placeSearch,
  supportFor,
  type Candidate,
  type Place,
  type Point,
} from "./search";
import { scenario } from "./view";
import { createLocator } from "./locator";
import { displaySite } from "./names";

type Coverage = Study["coverage"];
const el = (id: string) => document.getElementById(id)!;
const query = el("query") as HTMLInputElement;
const outsideScope = (code: string) => /^(97|98)/.test(code);
const french = new Intl.Collator("fr");
const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

function button(label: string, click: () => void) {
  const node = document.createElement("button");
  node.textContent = label;
  node.onclick = click;
  return node;
}

// The commune index and map can finish loading while a reader is tabbing
// through the results. Only restore focus within the list that owned it.
function replaceResults(list: HTMLElement, items: HTMLButtonElement[]) {
  // Preserve a pointer press through asynchronous map and search updates.
  if (
    list.childElementCount === items.length &&
    items.every((item, index) => item.isEqualNode(list.children[index]))
  )
    return;
  const active = document.activeElement;
  const focused =
    active instanceof HTMLButtonElement && active.parentElement === list
      ? active.value
      : undefined;
  list.replaceChildren(...items);
  if (focused === undefined) return;
  const replacement = items.find((item) => item.value === focused);
  replacement?.focus({ preventScroll: true });
  replacement?.scrollIntoView({ block: "nearest" });
}

async function json(path: string) {
  const response = await fetch(basePath + path, {
    mode: "same-origin",
    redirect: "error",
  });
  if (!response.ok) throw Error("Unavailable search data");
  return response.json();
}

type Exclusion = { station: string; name: string; exclusion: string };
export async function directory(
  expected: string | undefined,
  expanded: boolean,
) {
  const { sites, excluded, manifestSha256 } = await json("directory.json");
  if (manifestSha256 !== expected) throw Error("Stale station index");
  const rows = sites as (Omit<Candidate, "days"> & {
    days: string;
  })[];
  const ids = new Set<string>();
  const candidates = rows.map((row) => {
    validateSite(row);
    const bytes = atob(row.days);
    if (ids.has(row.id) || bytes.length !== 914)
      throw Error("Invalid day mask");
    ids.add(row.id);
    const site = !expanded || row.sourceName ? row : displaySite(row);
    return { ...site, days: Uint8Array.from(bytes, (c) => c.charCodeAt(0)) };
  });
  return { rows: candidates, excluded: excluded as Exclusion[] };
}

export function finder(
  sites: Candidate[],
  excluded: Exclusion[],
  getState: () => State,
  choose: (id: string, compare: boolean) => void,
) {
  let comparing = false;
  let point: Point | undefined;
  let place: Place | undefined;
  let filter: Set<string> | null = null;
  let area = "";
  let limit = 6;
  let placeLimit = 6;
  let matches: Place[] = [];
  let search = placeSearch([]);
  const places = el("places");
  const status = el("finder-status");
  let loading = false;
  let failed = false;
  let eligible = new Set<string>();
  let pinned = "";
  let scenarioKey = "";
  const coverage = new Map<Candidate, Coverage>();
  const unavailable = excluded
    .filter((row) => !outsideScope(row.station))
    .map((row) => ({
      ...row,
      key: normalize(row.name + " " + row.station),
    }));
  const keys = sites.map((site) => ({
    site,
    key: normalize([siteLabel(site), site.sourceName, site.station].join(" ")),
  }));
  const map = createLocator(
    el("locator"),
    sites.map((s) => ({
      id: s.id,
      name: siteLabel(s),
      lat: s.latitude,
      lon: s.longitude,
    })),
    (id) => {
      pinned = id;
      if (!point) {
        place = undefined;
        query.value = "";
      }
      matches = [];
      draw();
      el("matches").querySelector("button")?.focus();
    },
    (visible, label, manual) => {
      if (manual) {
        pinned = query.value = "";
        point = place = undefined;
        matches = [];
        limit = 6;
      }
      filter = visible;
      area = label;
      draw();
    },
  );
  // Redrawing the map must not collapse a disclosure or discard its focus.
  let previousQuery = "";
  function showExclusions(text: string, empty: boolean) {
    if (text === previousQuery) return;
    previousQuery = text;
    const omitted =
      text.length >= 3
        ? unavailable.filter((row) => row.key.includes(text))
        : [];
    const hidden = el("unavailable");
    hidden.replaceChildren();
    if (omitted.length) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent =
        omitted.length === 1
          ? "Une station écartée"
          : omitted.length + " stations écartées";
      details.append(summary);
      for (const row of omitted) {
        const label = document.createElement("p");
        label.textContent =
          row.name +
          " · " +
          row.station +
          " · " +
          (row.exclusion === "missing metadata"
            ? "Emplacement non documenté sur la période"
            : "Aucune période avec assez de relevés au même endroit");
        details.append(label);
      }
      details.open = empty;
      hidden.append(details);
    }
  }
  function draw() {
    const state = getState();
    const current = sites.find((s) => s.id === state.station)!;

    const text = normalize(query.value);
    const outside = place
      ? outsideScope(place[0])
      : /^(97|98)\d{3,6}$/.test(text);
    const center: Point = point ?? [current.longitude, current.latitude];
    const rows = keys
      .filter(({ site, key }) => {
        if (outside) return false;
        if (text && !place) return key.includes(text);
        return !filter || filter.has(site.id);
      })
      .map(({ site }) => ({
        site,
        range: distance(center, site),
        coverage: coverage.get(site)!,
      }))
      .sort(
        (a, b) => a.range - b.range || french.compare(a.site.name, b.site.name),
      );

    const suggestions = matches.slice(0, placeLimit).map((entry) => {
      const item = button(
        entry[1] +
          " · " +
          (entry[2].find((c) => c.startsWith(text)) ?? entry[2][0] ?? entry[0]),
        () => {
          status.after(places);
          place = entry;
          point = outsideScope(entry[0]) ? undefined : [entry[3], entry[4]];
          query.value = entry[1];
          matches = [];
          limit = 6;
          if (point) sync();
          else {
            map.overview();
            draw();
          }
          (el("matches").querySelector("button") ?? query).focus();
        },
      );
      item.value = entry[0];
      return item;
    });
    if (matches.length > placeLimit)
      suggestions.push(
        button("Autres communes", () => {
          placeLimit += 12;
          draw();
          places.querySelectorAll("button")[placeLimit - 12]?.focus();
        }),
      );
    if (failed)
      suggestions.push(
        button("Réessayer de charger les communes", () => {
          query.focus();
          void loadPlaces();
        }),
      );
    replaceResults(places, suggestions);
    const recommended =
      place &&
      rows.find(
        (r) => r.coverage.eligible && (!comparing || r.site.id !== current.id),
      );
    const index = rows.findIndex(({ site }) => site.id === pinned);
    if (index > 0) rows.unshift(...rows.splice(index, 1));

    if (outside)
      status.textContent =
        "Cette publication couvre la France métropolitaine, Corse comprise.";
    else if (matches.length && places.previousElementSibling === status)
      status.textContent = "Choisissez un lieu dans la liste.";
    else if (!rows.length)
      status.textContent = place
        ? "Aucune station disponible dans cette zone."
        : "Aucune station trouvée.";
    else if (comparing && rows.length === 1 && rows[0].site === current)
      status.textContent =
        "Pour comparer, cherchez une autre station ou choisissez une autre région.";
    else if (place)
      status.textContent =
        "Depuis le centre de " + place[1] + " · à vol d’oiseau";
    else if (text) status.textContent = "Stations correspondantes";
    else if (filter) status.textContent = area;
    else
      status.textContent =
        "Depuis la station de " + siteLabel(current) + " · à vol d’oiseau";
    el("near").textContent = outside
      ? ""
      : (comparing ? "Dates communes avec " + siteLabel(current) + " · " : "") +
        scenario(state);
    const visible = rows.slice(0, limit);
    if (recommended && !visible.includes(recommended))
      visible.push(recommended);
    const items = visible.map(({ site, range, coverage: c }) => {
      const active = site.id === state.station;
      const label = siteLabel(site);
      const item = button(label, () => choose(site.id, comparing));
      const meta = document.createElement("span");
      const tag = [
        active
          ? "Station actuelle"
          : site.id === state.compare
            ? "Comparaison"
            : "",
        site === recommended?.site
          ? "La plus proche dans cette zone avec assez de relevés"
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      if (tag) {
        const marker = document.createElement("b");
        marker.textContent = tag;
        item.prepend(marker);
      }
      const distanceLabel =
        place || (!text && !filter && !active)
          ? km.format(range) + " km · "
          : "";
      meta.textContent =
        distanceLabel +
        site.station +
        " · " +
        site.altitude +
        " m · " +
        c.complete +
        "/" +
        c.total +
        " jours " +
        (comparing ? "en commun" : "complets") +
        " · " +
        c.years +
        "\u00a0" +
        (c.years <= 1 ? "an" : "ans") +
        (c.eligible ? "" : " · Trop peu de relevés");
      item.append(meta);
      item.dataset.site = site.id;
      item.value = site.id;
      item.setAttribute("aria-disabled", String(comparing && active));
      if (comparing && active) item.onclick = null;
      return item;
    });
    replaceResults(el("matches"), items);
    const empty = !rows.length && !matches.length;
    showExclusions(outside ? "" : text, empty);
    if (empty && el("unavailable").firstElementChild)
      status.textContent = "Aucun résultat exploitable.";
    el("more-sites").hidden = limit >= rows.length;
    if (places.previousElementSibling !== status) {
      const notice = document.createElement("span");
      notice.className = "commune-notice";
      const messages = [
        "Chargement des communes…",
        "Communes indisponibles.",
        "Communes après les stations.",
        "Aucune commune trouvée.",
        "Recherche par commune disponible.",
      ];
      const active = loading
        ? 0
        : failed
          ? 1
          : matches.length
            ? 2
            : text.length >= 2
              ? 3
              : 4;
      // Keep station positions stable even when the new message wraps.
      messages.forEach((message, index) => {
        const line = document.createElement("span");
        if (index === active) line.textContent = message;
        else line.dataset.reserve = message;
        notice.append(line);
      });
      status.append(notice);
    }
  }
  function sync() {
    const state = getState();
    const key = [state.date, state.days, comparing ? state.station : ""].join(
      "/",
    );
    if (key !== scenarioKey) {
      scenarioKey = key;
      const support = supportFor(
        state,
        comparing ? sites.find((s) => s.id === state.station) : undefined,
      );
      eligible = new Set();
      for (const site of sites) {
        const result = support(site);
        coverage.set(site, result);
        if (result.eligible) eligible.add(site.id);
      }
    }
    map.update(state.station, state.compare, point, eligible);
    draw();
  }
  query.oninput = () => {
    pinned = "";
    limit = placeLimit = 6;
    const moved = !!point;
    point = place = undefined;
    if (!loading && !failed) status.after(places);
    matches = search(query.value);
    if (moved) sync();
    else draw();
  };
  el("more-sites").onclick = () => {
    const before = limit;
    limit += 12;
    draw();
    el("matches").querySelectorAll("button")[before]?.focus();
  };
  async function loadPlaces() {
    // Late suggestions follow existing targets in both visual and tab order.
    // The next edit restores the usual commune-first search.
    el("more-sites").after(places);
    failed = false;
    loading = true;
    draw();
    try {
      search = placeSearch(await json("places.json"));
      if (!place) matches = search(query.value);
      if (!el("matches").childElementCount) status.after(places);
    } catch {
      failed = true;
    }
    loading = false;
    draw();
  }
  let started = false;
  return (compare: boolean) => {
    comparing = compare;
    if (!compare) pinned = "";
    sync();
    if (
      !started &&
      document.getElementById("weather-root")!.dataset.expanded === "true"
    ) {
      started = true;
      void loadPlaces();
    }
  };
}
