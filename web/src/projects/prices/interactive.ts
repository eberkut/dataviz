import { calendarMarks, calendarPaths } from "./calendar";
import { shareView } from "../../lib/download";
import { pairedWeeks } from "./paired";
import { createNavigation } from "../../lib/navigation";
import {
  individual,
  comparisonCounts,
  latestObservation,
  descriptions,
  showKey,
  nextThreshold,
  euro,
  signedGap as gap,
  french,
  initial,
  months,
  observations,
  queryOf,
  stale,
  roundedMean,
  headline,
  readState,
  selected,
  seasonalProducts,
  stats,
  summary,
  totals,
  type Data,
  type State,
  type Row,
} from "./model";
import { chartUrl } from "./export";

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
const data: Data = JSON.parse(element("snapshot").textContent!);
const digest = element("snapshot").dataset.sha256!;
const selectors = ["produit", "mois", "week", "sort"] as const;
const [product, month, week, sort] = selectors.map((id) =>
  element<HTMLSelectElement>(id),
);
const matched = element<HTMLInputElement>("commun");
const premium = element<HTMLInputElement>("prime");
const wheel = document.querySelector<SVGSVGElement>("#wheel")!;
const radio = (value: string) =>
  document.querySelector<HTMLInputElement>(
    'input[name="format"][value="' + value + '"]',
  )!;
const previous = element<HTMLButtonElement>("prev-week");
const next = element<HTMLButtonElement>("next-week");
const independent = element<HTMLButtonElement>("independent");
const timeline = element("timeline");
const sources = element<HTMLDetailsElement>("sources");
const invalidWeek = element("invalid-week");
const corrections = document.querySelectorAll<HTMLAnchorElement>(
  "#unavailable a, #invalid-week a",
);
const fixture = !!document.querySelector(".watermark");
let state = initial;
let exportRequest = 0;
let rows: Row[] = [];
const navigation = createNavigation(history);
const market = element<HTMLSelectElement>("harvest-month");
const catalogue = element<HTMLDetailsElement>("catalogue-panel");
const picker = element<HTMLSelectElement>("crop-picker");
element("choose-crop").onsubmit = (event) => {
  event.preventDefault();
  const link = element<HTMLAnchorElement>("crop-" + picker.value);
  location.assign(link.href);
};
function overviewUrl() {
  const month = Number(market.value);
  return Number.isInteger(month) && month >= 1 && month <= months.length
    ? "?marche=" + month
    : location.pathname;
}

// The four opening calendars already have their paths. Draw the rest once,
// including when a shared monthly view switches back to the full year.
function drawCatalogue() {
  if (!catalogue.open || market.value !== "0") return;
  const pending = document.querySelectorAll<SVGGElement>(
    "#harvest g[data-deferred]",
  );
  if (!pending.length) return;
  const paths = calendarPaths(data);
  for (const group of pending) {
    const view = individual(initial, group.dataset.deferred!, initial.month);
    const marks = calendarMarks(observations(data, view), paths);
    const [lower, higher] = group.querySelectorAll("path");
    lower!.setAttribute("d", marks.lower);
    higher!.setAttribute("d", marks.higher);
    delete group.dataset.deferred;
  }
}
catalogue.addEventListener("toggle", drawCatalogue);

function showMonth(value: string) {
  market.value = value;
  if (!market.value) market.value = "0";
  const month = Number(market.value);
  const harvest = element("catalogue");
  if (month) catalogue.open = true;
  else drawCatalogue();
  harvest.classList.toggle("single-month", !!month);
  for (const link of harvest.querySelectorAll<HTMLAnchorElement>(".crop")) {
    const target = month || Number(link.dataset.default);
    const view = individual(initial, link.dataset.key!, target);
    link.href = queryOf(view, data.edition, digest);
    link.title = "Voir les prix · " + months[target - 1];
    const { total, count, result } = totals(observations(data, view, month));
    link.querySelector(".spoken")!.textContent =
      (month ? months[month - 1] + " · " : "") + result;
    link.querySelector(".monthly-count")!.textContent = total
      ? count + "/" + total
      : "—";
    link.style.setProperty(
      "--share",
      (total ? (100 * count) / total : 0) + "%",
    );
    link.classList.toggle("absent", !total);
    const note = link.querySelector("small")!;
    note.hidden = total >= 5;
    note.textContent = total
      ? "Moins de cinq semaines"
      : "Aucune semaine comparable";
  }
}
market.onchange = () => {
  element("unavailable").hidden = true;
  showMonth(market.value);
  navigation.push(overviewUrl(), market.id, market.id);
};
function fromUrl(event?: PopStateEvent) {
  navigation.cancel();
  const query = new URLSearchParams(location.search);
  const edition = query.get("edition");
  const sha = query.get("sha256");
  element("unavailable").hidden =
    (!edition || edition === data.edition) && (!sha || sha === digest);
  const restoreTimeline = timeline.contains(document.activeElement);
  const restorePanel = document.activeElement?.closest("#pairs, #weeks");
  const overview = ![
    "produit",
    "mois",
    "format",
    "jeudi",
    "commun",
    "prime",
    "tri",
  ].some((key) => query.has(key));
  document.body.classList.toggle("overview", overview);
  element("harvest").hidden = !overview;
  if (overview) {
    showMonth(query.get("marche") ?? "0");
    const target = document.getElementById(location.hash.slice(1));
    const panel = target?.closest("details");
    if (panel && element("harvest").contains(panel)) panel.open = true;
    if (
      !event &&
      !location.hash &&
      market.value !== "0" &&
      element("unavailable").hidden
    )
      catalogue.scrollIntoView();
  }
  state = readState(query, data);
  invalidWeek.hidden = !query.has("jeudi") || !!state.thursday;
  for (const link of corrections)
    link.href = overview ? overviewUrl() : queryOf(state, data.edition, digest);
  if (!overview) render();
  else updateMarket(true);
  if (location.hash === "#sources") sources.open = true;
  const focusId = event
    ? event.state?.focusId
    : overview && history.state?.focusId;
  const target = focusId
    ? document.getElementById(focusId)
    : restoreTimeline
      ? timeline.querySelector<HTMLButtonElement>(".chosen")
      : (restorePanel?.querySelector<HTMLButtonElement>(
          "button.chosen,tr.chosen button",
        ) ?? restorePanel?.querySelector("button"));
  if (target) {
    const panel = target.closest("details");
    if (panel && !panel.hidden) panel.open = true;
    target.focus({ preventScroll: true });
    // Browser scroll restoration can run after popstate and hide the control.
    requestAnimationFrame(() => {
      if (document.activeElement === target)
        target.scrollIntoView({ block: "nearest" });
    });
  }
}
function navigate(
  next: State,
  continuous = false,
  origin?: string,
  destination?: string,
) {
  const prior = state;
  state = next;
  element("unavailable").hidden = true;
  invalidWeek.hidden = true;
  const url = queryOf(state, data.edition, digest);
  if (continuous) navigation.replace(url);
  else navigation.push(url, origin, destination);
  render(prior);
}
const price = (n: number | null) => (n === null ? "—" : euro(n));
function inspect(row: Row) {
  return [
    "Semaine du " + french(row.date),
    "France " + price(row.fr),
    "hors France " + price(row.foreign),
    "écart " + gap(row.gap),
    descriptions[row.status],
  ].join(" · ");
}

// All supported months share a scale, regardless of the current premium.
const pairs = months.map((_, i) =>
  pairedWeeks(data, { ...initial, month: i + 1 }),
);
const pairScale = Math.max(...pairs.map(({ max }) => max));
const pairMenu = element<HTMLSelectElement>("paired-month");
pairs.forEach(({ common }, i) => {
  if (common.length)
    pairMenu.add(new Option(months[i] + " · " + common.length, String(i + 1)));
});
element("paired-choice").hidden = pairMenu.length < 2;
pairMenu.onchange = () =>
  navigate(
    { ...state, month: Number(pairMenu.value), thursday: undefined },
    false,
    pairMenu.id,
    pairMenu.id,
  );
let pair: ReturnType<typeof pairedWeeks> | undefined;
function pairedDetail(index: number) {
  const { loose, net } = pair!;
  const a = loose[index]!,
    b = net[index]!;
  const table = document.createElement("table");
  table.createCaption().textContent =
    "Semaine du " + french(a.date) + " · Prix TTC en €/kg";
  const head = table.createTHead().insertRow();
  for (const label of ["Format", "France", "Hors France", "Écart"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    head.append(cell);
  }
  const body = table.createTBody();
  for (const [i, w] of [a, b].entries()) {
    const row = tr(
      [
        i ? "Filet 1 kg" : "Vrac",
        price(w.fr),
        price(w.foreign),
        gap(w.gap),
      ].map((value) => value.replace(" €/kg", "")),
    );
    for (const cell of row.querySelectorAll("td"))
      cell.dataset.label = head.cells[cell.cellIndex]!.textContent;
    row.classList.toggle("current-pack", i === (state.pack === "vrac" ? 0 : 1));
    body.append(row);
  }
  const note = document.createElement("p");
  if (a.gap === null || b.gap === null)
    note.textContent =
      "Prix manquant (—). Cette semaine est exclue de la comparaison.";
  else {
    const diff = b.fr! - a.fr!;
    note.textContent =
      diff === 0
        ? "Les courgettes françaises coûtaient le même prix au kilo en vrac et en filet."
        : "Pour les courgettes françaises, le filet coûtait " +
          euro(Math.abs(diff)) +
          (diff < 0 ? " de moins" : " de plus") +
          " que le vrac.";
  }
  element("focus").replaceChildren(table, note);
  const plot = element("pairs");
  plot.querySelector(".pair-detail")?.remove();
  const selected = plot.querySelector("button.chosen");
  if (selected) {
    const detail = document.createElement("div");
    detail.className = "pair-detail";
    detail.append(table.cloneNode(true), note.cloneNode(true));
    selected.after(detail);
  }
}

const day = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

function spoken(text: string) {
  const hint = document.createElement("small");
  hint.className = "spoken";
  hint.textContent = text;
  return hint;
}

element("see-gaps").onclick = () => {
  element<HTMLDetailsElement>("paired").open = true;
  explore(state, "see-gaps", "paired-period");
};

function drawPairs() {
  pair = state.matched ? pairs[state.month - 1] : undefined;
  const panel = element<HTMLDetailsElement>("paired");
  element("budget-pairs").hidden = panel.hidden = !pair?.common.length;
  const plot = element("pairs");
  plot.replaceChildren();
  if (!pair || !pair.common.length) return;
  const { common, smaller, opposite, cheaper } = pair;
  pairMenu.value = String(state.month);
  const min = -pairScale,
    max = pairScale;
  const n = common.length;
  element("paired-period").textContent =
    months[state.month - 1] + " · centimes par kilo";
  element("single-week").hidden = n !== 1;
  element("paired-facts").querySelector("dl")!.hidden = n === 1;
  for (const [id, count] of Object.entries({ smaller, opposite, cheaper }))
    element(id).textContent = count + "/" + n;
  const pos = (n: number) => (100 * (n - min)) / (max - min) + "%";
  plot.style.setProperty("--zero", pos(0));
  const signed = (n: number) => (n > 0 ? "+" + n : String(n));
  const header = document.createElement("div");
  header.className = "pair-line axis";
  for (const text of ["Date", "", "● Vrac", "◆ Filet"]) {
    const label = document.createElement("span");
    label.textContent = text;
    header.append(label);
  }
  for (const value of [min, 0, max]) {
    const tick = document.createElement("b");
    tick.style.left = pos(value);
    tick.textContent = signed(value);
    header.children[1]!.append(tick);
  }
  plot.append(header);
  for (const [i, w] of common.entries()) {
    const year = w.date.slice(0, 4);
    const button = document.createElement("button");
    button.className = "pair-line";
    button.dataset.date = w.date;
    const first = year !== common[i - 1]?.date.slice(0, 4);
    button.classList.toggle("first", first);
    button.onclick = () => {
      navigate({ ...state, thursday: w.date });
      plot.querySelector(".pair-detail")?.scrollIntoView({ block: "nearest" });
    };
    const date = document.createElement("span");
    date.append(
      spoken("Semaine du "),
      day.format(new Date(w.date)) + "\n" + year,
    );
    const track = document.createElement("span");
    button.append(date, track);
    for (const [label, value] of [
      ["Vrac", w.loose],
      ["Filet", w.net],
    ] as const) {
      const reading = document.createElement("span");
      const amount = document.createElement("data");
      amount.value = String(value);
      amount.textContent = signed(value);
      reading.append(
        spoken(label + " "),
        amount,
        spoken(
          Math.abs(value) === 1 ? " centime par kilo" : " centimes par kilo",
        ),
      );
      button.append(reading);
    }
    const link = document.createElement("i");
    link.style.left = pos(Math.min(w.loose, w.net));
    link.style.width = (100 * Math.abs(w.loose - w.net)) / (max - min) + "%";
    track.append(link);
    for (const value of [w.loose, w.net]) {
      const dot = document.createElement("b");
      dot.style.left = pos(value);
      track.append(dot);
    }
    plot.append(button);
  }
}

function updateLimit() {
  if (!pair?.common.length) return;
  const min = -pairScale,
    max = pairScale;
  const limit = state.premium;
  const style = element("pairs").style;
  style.setProperty("--marker", limit && limit <= max ? "block" : "none");
  style.setProperty(
    "--limit",
    (100 * (Math.min(limit, max) - min)) / (max - min) + "%",
  );
  const marker =
    limit > max
      ? "Votre seuil dépasse tous les écarts affichés."
      : limit
        ? "Le trait pointillé marque votre seuil de +" +
          limit +
          " centimes par kilo."
        : "Sans supplément.";
  const { rows: budget, joined, both } = pair.withinBudget(limit);
  element("overlap").querySelector("b")!.textContent =
    both + "/" + joined.length;
  element("budget-pairs")
    .querySelectorAll(".budget-row")
    .forEach((row, index) => {
      const { marks, count } = budget[index]!;
      const strip = row.querySelector("span")!;
      if (strip.childElementCount !== marks.length)
        strip.replaceChildren(...marks.map(() => document.createElement("i")));
      marks.forEach((met, i) => {
        const mark = strip.children[i]!;
        mark.classList.toggle("met", met);
        mark.classList.toggle("joined", joined[i]);
      });
      row.querySelector("b")!.textContent = count + "/" + marks.length;
    });
  const loose = budget[0]!.count;
  const net = budget[1]!.count;
  const total = pair.common.length;
  const counts = `Dans le budget · vrac\u00a0${loose}/${total} · filet\u00a0${net}/${total}`;
  element("budget-count").textContent = counts;
  element("paired-limit").textContent =
    marker + "\n" + counts + "\nLes deux formats · " + both + "/" + total;
}

function highlight() {
  const index = week.selectedIndex;
  const row = rows[index];
  previous.setAttribute("aria-disabled", String(index <= 0));
  next.setAttribute("aria-disabled", String(index >= rows.length - 1));
  for (const node of document.querySelectorAll(".chosen"))
    node.classList.remove("chosen");
  const inspection = element("inspection");
  const detail =
    state.thursday && row
      ? selected(data, state).name + " · " + inspect(row)
      : "";
  if (inspection.textContent !== detail) inspection.textContent = detail;
  if (!row) {
    element("focus").textContent = "Aucun relevé pour ce mois.";
    return;
  }

  for (const node of document.querySelectorAll(
    '[data-date="' + row.date + '"]',
  ))
    if (state.thursday || timeline.contains(node)) node.classList.add("chosen");
  if (pair) {
    const column = pair.common.findIndex((w) => w.date === state.thursday);
    if (column >= 0)
      for (const strip of document.querySelectorAll(".budget-row span"))
        strip.children[column]?.classList.add("chosen");
  }
  for (const button of element("pairs").querySelectorAll("button"))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.date === state.thursday),
    );
  for (const button of timeline.querySelectorAll("button")) {
    const active = button.dataset.date === row.date;
    button.tabIndex = active ? 0 : -1;
    button.setAttribute("aria-pressed", String(active));
  }
  if (pair) return pairedDetail(index);
  const heading = document.createElement("b");
  heading.textContent =
    "Semaine du " + french(row.date) + " · " + descriptions[row.status];
  const values = [
    ["France", price(row.fr)],
    ["Hors France", price(row.foreign)],
    ["Écart", gap(row.gap)],
  ];
  element("focus").replaceChildren(
    heading,
    ...values.map(([label, amount]) => {
      const col = document.createElement("span");
      const number = document.createElement("strong");
      number.textContent = amount!;
      col.append(label!, number);
      return col;
    }),
  );
}

function selectWeek(index: number) {
  const row = rows[index];
  if (row) navigate({ ...state, thursday: row.date });
}

function drawTimeline() {
  const fragment = document.createDocumentFragment();
  let group: HTMLElement;
  rows.forEach((row, index) => {
    const year = row.date.slice(0, 4);
    if (year !== rows[index - 1]?.date.slice(0, 4)) {
      group = document.createElement("div");
      const label = document.createElement("b");
      label.textContent = year;
      group.append(label);
      fragment.append(group);
    }
    const button = document.createElement("button");
    button.dataset.date = row.date;
    button.className = row.status;
    button.textContent = row.date.slice(8);
    button.setAttribute("aria-label", inspect(row));
    button.onclick = () => selectWeek(index);
    group.append(button);
  });
  timeline.replaceChildren(fragment);
}
timeline.onkeydown = (event) => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const delta = {
    ArrowLeft: -1,
    ArrowRight: 1,
    Home: -week.selectedIndex,
    End: rows.length - 1 - week.selectedIndex,
  };
  if (!Object.hasOwn(delta, event.key)) return;
  event.preventDefault();
  selectWeek(week.selectedIndex + delta[event.key as keyof typeof delta]);
  timeline.querySelector<HTMLButtonElement>(".chosen")?.focus();
};

function tr(labels: string[]) {
  const row = document.createElement("tr");
  labels.forEach((text, i) => {
    const cell = document.createElement(i ? "td" : "th");
    if (cell instanceof HTMLTableCellElement && !i) cell.scope = "row";
    cell.textContent = text;
    row.append(cell);
  });
  return row;
}
function explore(view: State, origin: string, destination = "story") {
  navigate(view, false, origin, destination);
  const target = element(destination);
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
}

function offerRecovery(button: HTMLButtonElement, change: Partial<State>) {
  const local = element<HTMLButtonElement>("local-recovery");
  local.hidden = false;
  local.textContent = button.textContent;
  for (const action of [button, local])
    action.onclick = () =>
      explore({ ...state, ...change, thursday: undefined }, action.id);
}

function annual(all: Row[]) {
  const product = selected(data, state);
  element("annual-context").textContent =
    product.name +
    " · " +
    (state.matched
      ? "Semaines communes aux deux formats"
      : "Semaines comparables") +
    " · " +
    euro(state.premium) +
    " de supplément · Jusqu’à la semaine du " +
    french(data.weeks.at(-1)!);
  let bestMonth = 0;
  let bestTotal = 0;
  let selectedTotal = 0;
  for (const button of element("annual").querySelectorAll("button")) {
    const number = Number(button.dataset.month);
    const { total, count, result, period } = totals(
      all.filter((row) => row.month === number),
    );
    if (number === state.month) selectedTotal = total;
    if (total > bestTotal) {
      bestMonth = number;
      bestTotal = total;
    }
    const option = month.options[number - 1]!;
    const label = months[number - 1] + " · " + total;
    if (option.text !== label) option.text = label;
    button.setAttribute("aria-pressed", String(number === state.month));
    button.querySelector("small")!.textContent = period;
    const fraction = total ? count + "/" + total : "—";
    button.querySelector("b")!.textContent = fraction;
    button.setAttribute("aria-description", result);
    button.classList.toggle("sparse", total > 0 && total < 5);
    button.classList.toggle("empty", !total);
    button.querySelector("i")!.style.width =
      (total ? (100 * count) / total : 0) + "%";
  }
  const suggestion = element<HTMLButtonElement>("supported-month");
  suggestion.hidden = !!selectedTotal || !bestTotal || !independent.hidden;
  if (!suggestion.hidden) {
    suggestion.textContent = `Voir ${months[bestMonth - 1]} · ${bestTotal} semaine${bestTotal === 1 ? "" : "s"}`;
    offerRecovery(suggestion, { month: bestMonth });
  }
}
element("annual")
  .querySelectorAll("button")
  .forEach((button) => {
    button.id = "month-" + button.dataset.month;
    button.onclick = () =>
      explore(
        {
          ...state,
          month: Number(button.dataset.month),
          thursday: undefined,
        },
        button.id,
      );
  });

const marketMenu = element<HTMLSelectElement>("season-month");
marketMenu.onchange = () =>
  navigate(
    { ...state, month: Number(marketMenu.value), thursday: undefined },
    false,
    marketMenu.id,
    marketMenu.id,
  );
function season() {
  sort.value = state.sort;
  marketMenu.value = String(state.month);
  const table = element<HTMLTableElement>("products");
  table.caption!.textContent =
    months[state.month - 1] + " · " + euro(state.premium) + " de supplément";
  const list = seasonalProducts(data, state);
  element("no-products").hidden = list.length > 0;
  element("monthly-results").hidden = !list.length;
  const current = selected(data, state).key;
  table.tBodies[0]!.replaceChildren(
    ...list.map(({ series, average, total, count, period }) => {
      const row = tr(["", gap(roundedMean(average)), count + "/" + total]);
      const link = document.createElement("a");
      const view = individual(state, series.key, state.month);
      link.id = "product-" + series.key;
      link.href = queryOf(view, data.edition, digest);
      link.onclick = (event) => {
        if (
          event.button ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        explore(view, link.id);
      };
      if (total < 5) row.classList.add("limited");
      if (series.key === current && !state.matched)
        link.setAttribute("aria-current", "true");
      link.textContent = series.name;
      row.cells[0]!.append(link);
      const note = document.createElement("small");
      note.textContent = period;
      if (view.product === "courgette") {
        const basis = document.createElement("small");
        basis.id = link.id + "-basis";
        basis.textContent = "Semaines propres au format";
        link.setAttribute("aria-describedby", basis.id);
        row.cells[0]!.append(basis);
      }
      row.cells[0]!.append(note);
      return row;
    }),
  );
}
function updateCoverage(result: ReturnType<typeof stats>) {
  element("pack-basis").hidden = state.matched;
  element("basis").textContent = result.basis;
  element("local-basis").textContent = result.localBasis;
  element("exception").textContent = result.exception.replace(
    " €/kg",
    "\u00a0€/kg",
  );
  const { alternative, additional, total } = result;
  element("local-recovery").hidden = true;
  independent.hidden = !alternative;
  if (alternative) {
    const change = { pack: alternative, matched: false };
    const count = stats(data, { ...state, ...change }).total;
    independent.textContent =
      "Voir " +
      (count === 1 ? "la semaine" : "les " + count + " semaines") +
      (alternative === "filet" ? " en filet" : " en vrac");
    offerRecovery(independent, change);
  }
  element("budget-count").textContent = total
    ? `Dans le budget · ${result.result}`
    : state.matched
      ? "Aucune semaine commune"
      : result.result;
  const nextBudget = element("next-budget");
  const next = nextThreshold(result.rows);
  nextBudget.hidden = state.matched || !next;
  if (next && !state.matched) {
    nextBudget.textContent =
      "Essayer " +
      euro(next.premium) +
      " pour inclure " +
      (next.extra === 1
        ? "une semaine de plus"
        : next.extra + " semaines de plus");
    nextBudget.onclick = () => {
      navigate(
        { ...state, premium: next.premium },
        false,
        nextBudget.id,
        premium.id,
      );
      premium.focus();
    };
  }
  const gain = element("gain");
  gain.hidden = !state.premium || !total;
  const format =
    state.product === "courgette"
      ? state.pack === "filet"
        ? " en filet"
        : " en vrac"
      : "";
  gain.textContent =
    additional === 0
      ? "Aucune semaine de plus" + format + " avec ce supplément."
      : "Avec ce supplément, le produit français entre dans votre budget " +
        (additional === 1
          ? "une semaine de plus"
          : additional + " semaines de plus") +
        format +
        ".";
}

function updateMarket(overview = false) {
  const markets = overview
    ? (["2502", "2503"] as const)
    : [selected(data, state).market];
  const warnings = markets
    .filter((m) => stale(data, Date.now(), m))
    .map((m) => {
      const latest = latestObservation(data, m);
      const label = m === "2502" ? "Légumes" : "Fruits";
      return (
        label +
        " · " +
        (latest
          ? "Le dernier relevé remonte à la semaine du " +
            french(latest) +
            ", il y a au moins trois semaines."
          : "Aucun prix disponible.")
      );
    });
  element("stale").hidden = fixture || !warnings.length;
  element("delay").textContent = warnings.join(" ");
}

function comparisonText(id: string, text: string) {
  const target = element(id);
  if (target.textContent === text) return;
  const parts = text.split(comparisonCounts);
  target.replaceChildren(
    ...parts.map((part, index) => {
      if (index % 2 === 0) return part;
      const strong = document.createElement("strong");
      strong.textContent = part;
      return strong;
    }),
  );
}

// A premium change affects eligibility, never the underlying prices or dates.
const marks = new Map(
  Array.from(
    wheel.querySelectorAll<SVGPathElement>("path[data-date]"),
    (path) => [path.dataset.date!, path] as const,
  ),
);
function drawCalendar(all: Row[], premiumOnly: boolean) {
  for (const row of all) {
    const path = marks.get(row.date)!;
    if (premiumOnly && path.classList.contains(row.status)) continue;
    path.setAttribute("class", row.status);
    path.classList.toggle("active", row.month === state.month);
    let tip = path.querySelector<SVGTitleElement>("title");
    if (!tip) {
      tip = document.createElementNS("http://www.w3.org/2000/svg", "title");
      path.append(tip);
    }
    tip.textContent = inspect(row);
  }
  if (!premiumOnly) {
    for (const label of wheel.querySelectorAll<SVGElement>(".month, .future"))
      label.classList.toggle(
        "active",
        Number(label.dataset.month) === state.month,
      );
  }
}

function weeklyDetails(title: string) {
  drawPairs();
  const requested = state.thursday;
  week.replaceChildren(...rows.map((w) => new Option(french(w.date), w.date)));
  week.value =
    rows.find((w) => w.date === requested)?.date ??
    rows.find((w) => w.status !== "missing" && w.status !== "excluded")?.date ??
    rows[0]?.date ??
    "";
  const table = element<HTMLTableElement>("weeks");
  table.caption!.textContent =
    title + " · " + months[state.month - 1] + " · Prix TTC en €/kg";
  table.tBodies[0]!.replaceChildren(
    ...rows.map((w) => {
      const row = tr([
        french(w.date),
        price(w.fr).split(" ")[0]!,
        price(w.foreign).split(" ")[0]!,
        gap(w.gap).split(" ")[0]!,
        descriptions[w.status],
      ]);
      row.dataset.date = w.date;
      const button = document.createElement("button");
      button.textContent = french(w.date);
      button.onclick = () => navigate({ ...state, thursday: w.date });
      row.cells[0]!.replaceChildren(button);
      return row;
    }),
  );
  element("week-context").textContent = title + " · " + months[state.month - 1];
  drawTimeline();
}

function updateEligibility(before: Row[]) {
  const buttons = timeline.querySelectorAll("button");
  const entries = element<HTMLTableElement>("weeks").tBodies[0]!.rows;
  rows.forEach((row, i) => {
    const previousStatus = before[i]!.status;
    if (previousStatus === row.status) return;
    const button = buttons[i]!;
    button.classList.replace(previousStatus, row.status);
    button.setAttribute("aria-label", inspect(row));
    entries[i]!.cells[4]!.textContent = descriptions[row.status];
  });
}

function render(prior?: State) {
  element("outside").textContent = "";
  exportRequest++;
  element("manual").hidden = true;
  element("download").hidden = true;
  element("notice").textContent = "";
  const sameSeries =
    prior &&
    prior.month === state.month &&
    prior.product === state.product &&
    prior.pack === state.pack &&
    prior.matched === state.matched;
  if (sameSeries && prior.premium === state.premium) {
    if (prior.sort !== state.sort) season();
    if (prior.thursday === state.thursday) return;
    if (state.thursday) {
      week.value = state.thursday;
      highlight();
      return;
    }
  }

  const { product: key, month: m, premium: n, pack } = state;
  const before = rows;
  const result = stats(data, state);
  rows = result.rows;
  const premiumOnly = Boolean(sameSeries && prior.thursday === state.thursday);
  if (!premiumOnly) {
    const courgette = key === "courgette";
    product.value = key;
    month.value = String(m);
    radio(pack).checked = true;
    matched.checked = state.matched;
    element("packs").hidden = !courgette;
    element("caption").textContent =
      months[m - 1] +
      (courgette ? " · " + (pack === "vrac" ? "vrac" : "filet") : "");
    // Reserve room for both ends of the slider so taps stay on target.
    comparisonText("summary-size", summary(data, { ...state, premium: 200 }));
    weeklyDetails(selected(data, state).name);
    updateMarket();
  } else {
    updateEligibility(before);
  }
  premium.value = String(n);
  premium.setAttribute("aria-valuetext", euro(n));
  element("amount").textContent = euro(n);
  element("story").textContent = headline(data, state);
  comparisonText("summary", summary(data, state));
  updateCoverage(result);
  element("count").textContent = result.total
    ? result.count + "/" + result.total
    : "—";
  element("unit").textContent = result.unit;
  const all = observations(data, state);
  drawCalendar(all, premiumOnly);
  for (const key of document.querySelectorAll<HTMLElement>(
    ".legend [data-key]",
  ))
    key.hidden = !showKey(key.dataset.key!, state);
  updateLimit();
  highlight();

  annual(all);
  season();
}
product.onchange = () => {
  navigate({
    ...state,
    product: product.value,
    pack: "vrac",
    matched: product.value === "courgette",
  });
  // Enlarged pack controls can collapse above the focused selector in Firefox.
  if (document.activeElement === product) {
    const { top, bottom } = product.getBoundingClientRect();
    if (bottom <= 0 || top >= window.innerHeight)
      product.scrollIntoView({ block: "nearest" });
  }
};
month.onchange = () =>
  navigate({ ...state, month: Number(month.value), thursday: undefined });
for (const pack of ["vrac", "filet"] as const)
  radio(pack).onchange = () => navigate({ ...state, pack });
matched.onchange = () => navigate({ ...state, matched: matched.checked });
week.onchange = () => navigate({ ...state, thursday: week.value });
previous.onclick = () => selectWeek(week.selectedIndex - 1);
next.onclick = () => selectWeek(week.selectedIndex + 1);
sort.onchange = () => navigate({ ...state, sort: sort.value as State["sort"] });
premium.oninput = () =>
  navigate({ ...state, premium: Number(premium.value) }, true);
element("less").onclick = () => {
  if (state.premium > 0) navigate({ ...state, premium: state.premium - 5 });
};
element("more").onclick = () => {
  if (state.premium < 200) navigate({ ...state, premium: state.premium + 5 });
};
element("reset").onclick = () => {
  sources.open = false;
  element<HTMLDetailsElement>("weekly").open = false;
  element<HTMLDetailsElement>("paired").open = false;
  navigate(initial);
};
for (const correction of corrections)
  correction.onclick = (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (document.body.classList.contains("overview")) {
      location.href = correction.href;
      return;
    }
    navigate(state, true);
    element("story").focus();
  };
wheel.onclick = (event) => {
  if (!(event.target instanceof SVGElement)) return;
  const { month, date } = event.target.dataset;
  if (!month) return;
  if (date && !data.weeks.includes(date)) {
    element("outside").textContent =
      french(date) + " · Hors période de relevé. La sélection reste inchangée.";
  } else {
    navigate({ ...state, month: Number(month), thursday: date });
  }
  if (date)
    element("outside").parentElement!.scrollIntoView({ block: "nearest" });
};
window.onpopstate = fromUrl;
document
  .querySelectorAll<HTMLAnchorElement>(
    'a[href$="#sources"], .shortcuts a[href^="#"], .readout a, .change-product, .pair-actions a',
  )
  .forEach((link, index) => {
    link.id = "jump-" + index;
    link.onclick = (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      let target = element(link.hash.slice(1));
      if (target === sources) {
        sources.open = true;
        target = sources.querySelector("summary")!;
      }
      if (location.hash !== link.hash)
        navigation.push(
          (navigation.pendingUrl ?? location.search) + link.hash,
          link.id,
          target.id,
        );
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    };
  });
element("share").onclick = async () => {
  const shared = state;
  const url = new URL(queryOf(state, data.edition, digest), location.href).href;
  try {
    if ((await shareView(url)) && shared === state)
      element("notice").textContent = "Lien copié.";
  } catch (error) {
    if (shared !== state) return;
    if (error instanceof Error && error.name === "AbortError") return;
    element("manual").hidden = false;
    const link = element<HTMLInputElement>("link");
    link.value = url;
    link.select();
  }
};
for (const format of ["png", "svg"] as const) {
  element(format === "png" ? "export" : "svg").onclick = async () => {
    const request = ++exportRequest;
    const link = element<HTMLAnchorElement>("download");
    link.hidden = true;
    element("notice").textContent = "";
    try {
      const url = await chartUrl(wheel, data, state, digest, format);
      if (request !== exportRequest) return;
      link.textContent = "Télécharger à nouveau (" + format.toUpperCase() + ")";
      link.href = url;
      link.download = "a-prix-mur." + format;
      link.hidden = false;
      link.click();
    } catch {
      if (request !== exportRequest) return;
      element("notice").textContent =
        "Export indisponible. Consultez le tableau des prix.";
    }
  };
}
for (const link of document.querySelectorAll<HTMLAnchorElement>(
  "#harvest a[data-period]",
)) {
  const section = link.classList.contains("example") ? "example" : "period";
  link.id = `${section}-${link.dataset.key}-${link.dataset.period}`;
  const view = individual(
    initial,
    link.dataset.key!,
    Number(link.dataset.period),
  );
  link.href = queryOf(view, data.edition, digest);
}
// A product opens a new document. Back may rebuild the overview from scratch.
element("harvest").addEventListener("click", (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element).closest("a[data-key]");
  if (link) history.replaceState({ focusId: link.id }, "");
});
fromUrl();
element("catalogue-fallback").hidden = true;
element("fallback").hidden = true;
performance.mark("chart-ready");
