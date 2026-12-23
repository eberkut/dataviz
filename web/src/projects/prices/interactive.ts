import { createNavigation } from "../../lib/navigation";
import {
  courgettePack,
  latestObservation,
  descriptions,
  euro,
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
const correction = element("unavailable").querySelector("a")!;
const fixture = !!document.querySelector(".watermark");
let state = initial;
let exportRequest = 0;
let rows: Row[] = [];
const navigation = createNavigation(history);
function fromUrl(event?: PopStateEvent) {
  navigation.cancel();
  const query = new URLSearchParams(location.search);
  const edition = query.get("edition");
  const sha = query.get("sha256");
  element("unavailable").hidden =
    (!edition || edition === data.edition) && (!sha || sha === digest);
  const restoreTimeline = timeline.contains(document.activeElement);
  state = readState(query, data);
  correction.href = queryOf(state, data.edition, digest);
  render();
  if (location.hash === "#sources") sources.open = true;
  const focusId = event?.state?.focusId;
  const target = focusId
    ? document.getElementById(focusId)
    : restoreTimeline && timeline.querySelector<HTMLButtonElement>(".chosen");
  if (target) {
    target.focus({ preventScroll: true });
    // Browser scroll restoration can run after popstate and hide the control.
    requestAnimationFrame(() => {
      if (document.activeElement === target)
        target.scrollIntoView({ block: "nearest" });
    });
  }
}
function navigate(next: State, continuous = false, origin?: string) {
  const prior = state;
  state = next;
  element("unavailable").hidden = true;
  const url = queryOf(state, data.edition, digest);
  if (continuous) navigation.replace(url);
  else navigation.push(url, origin, origin ? "story" : undefined);
  render(prior);
}
const price = (n: number | null) => (n === null ? "—" : euro(n));
const gap = (n: number | null) =>
  n !== null && n > 0 ? "+" + price(n) : price(n);
function inspect(row: Row) {
  return [
    french(row.date),
    "France " + price(row.fr),
    "hors France " + price(row.foreign),
    "écart " + gap(row.gap),
    descriptions[row.status],
  ].join(" · ");
}

function highlight(showInspection = false) {
  const index = week.selectedIndex;
  const row = rows[index];
  previous.setAttribute("aria-disabled", String(index <= 0));
  next.setAttribute("aria-disabled", String(index >= rows.length - 1));
  for (const node of document.querySelectorAll(".chosen"))
    node.classList.remove("chosen");
  element("inspection").textContent = "";
  if (!row) {
    element("focus").textContent = "Aucun relevé pour ce mois.";
    return;
  }
  if (showInspection)
    element("inspection").textContent =
      selected(data, state).name + " · " + inspect(row);
  for (const node of document.querySelectorAll(
    '[data-date="' + row.date + '"]',
  ))
    node.classList.add("chosen");
  for (const button of timeline.querySelectorAll("button")) {
    const active = button.dataset.date === row.date;
    button.tabIndex = active ? 0 : -1;
    button.setAttribute("aria-pressed", String(active));
  }
  const heading = document.createElement("b");
  heading.textContent = french(row.date) + " · " + descriptions[row.status];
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
function explore(view: State, origin: string) {
  navigate(view, false, origin);
  element("story").focus({ preventScroll: true });
  element("story").scrollIntoView({ block: "start" });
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
    " de supplément";
  for (const button of element("annual").querySelectorAll("button")) {
    const month = Number(button.dataset.month);
    const { total, count, result } = totals(
      all.filter((row) => row.month === month),
    );
    button.setAttribute("aria-pressed", String(month === state.month));
    const fraction = total ? count + "/" + total : "—";
    button.querySelector("b")!.textContent = fraction;
    button.setAttribute("aria-description", result);
    button.classList.toggle("sparse", total > 0 && total < 5);
    button.classList.toggle("empty", !total);
    button.querySelector("i")!.style.width =
      (total ? (100 * count) / total : 0) + "%";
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

function season() {
  sort.value = state.sort;
  element("season-month").textContent = months[state.month - 1]!;
  const table = element<HTMLTableElement>("products");
  table.caption!.textContent =
    months[state.month - 1] + " · " + euro(state.premium) + " de supplément";
  const list = seasonalProducts(data, state);
  element("no-products").hidden = list.length > 0;
  element("monthly-results").hidden = !list.length;
  const current = selected(data, state).key;
  table.tBodies[0]!.replaceChildren(
    ...list.map(({ series, average, total, count, lastYear }) => {
      const row = tr(["", gap(roundedMean(average)), count + "/" + total]);
      const link = document.createElement("a");
      const pack = courgettePack(series.key);
      const view: State = {
        ...state,
        matched: false,
        thursday: undefined,
        product: pack ? "courgette" : series.key,
        pack: pack ?? "vrac",
      };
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
      if (series.key === current) link.setAttribute("aria-current", "true");
      link.textContent = series.name;
      row.cells[0]!.append(link);
      if (lastYear) {
        const note = document.createElement("small");
        note.textContent = "Dernière comparaison en " + lastYear;
        row.cells[0]!.append(note);
      }
      return row;
    }),
  );
}
function updateCoverage(result: ReturnType<typeof stats>) {
  element("basis").textContent = result.basis;
  const { alternative, additional, total } = result;
  independent.hidden = !alternative;
  if (alternative) {
    const comparison = { ...state, pack: alternative, matched: false };
    const count = stats(data, comparison).total;
    independent.textContent =
      "Voir " +
      (count === 1 ? "la semaine" : "les " + count + " semaines") +
      (alternative === "filet" ? " en filet" : " en vrac");
    independent.onclick = () =>
      explore({ ...comparison, thursday: undefined }, independent.id);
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
      : "Avec ce supplément, vous gagnez " +
        (additional === 1 ? "une semaine" : additional + " semaines") +
        format +
        ".";
}

function updateMarket() {
  const { market } = selected(data, state);
  const latest = latestObservation(data, market);
  const label = market === "2502" ? "Légumes" : "Fruits";
  element("stale").hidden = fixture || !stale(data, Date.now(), market);
  element("delay").textContent =
    label +
    " · " +
    (latest
      ? "Dernier prix relevé le " +
        french(latest) +
        ", il y a au moins trois semaines."
      : "Aucun prix disponible.");
}

function comparisonText(id: string, text: string) {
  const parts = text.split(/(\d+(?: semaines?)? sur \d+)/);
  element(id).replaceChildren(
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
    element("story-size").textContent = headline(data, {
      ...state,
      premium: 0,
    });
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
  highlight(
    Boolean(state.thursday && premiumOnly && element("inspection").textContent),
  );
  annual(all);
  season();
}
product.onchange = () =>
  navigate({
    ...state,
    product: product.value,
    pack: "vrac",
    matched: product.value === "courgette",
  });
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
  navigate(initial);
};
correction.onclick = (event) => {
  event.preventDefault();
  navigate(state, true);
};
wheel.onclick = (event) => {
  if (!(event.target instanceof SVGElement)) return;
  const { month, date } = event.target.dataset;
  if (!month) return;
  if (date && !data.weeks.includes(date)) {
    element("inspection").textContent =
      french(date) + " · Hors période de relevé. La sélection reste inchangée.";
  } else {
    navigate({ ...state, month: Number(month), thursday: date });
    if (date)
      element("inspection").textContent =
        selected(data, state).name + " · " + inspect(rows[week.selectedIndex]!);
  }
  if (date) element("inspection").scrollIntoView({ block: "nearest" });
};
window.onpopstate = fromUrl;
document
  .querySelectorAll<HTMLAnchorElement>('a[href$="#sources"]')
  .forEach((link, index) => {
    link.id = "source-link-" + index;
    link.onclick = (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      sources.open = true;
      const summary = sources.querySelector("summary")!;
      summary.id = "source-heading";
      if (location.hash !== "#sources")
        navigation.push(
          (navigation.pendingUrl ?? location.search) + "#sources",
          link.id,
          summary.id,
        );
      summary.focus();
      sources.scrollIntoView({ block: "start" });
    };
  });
element("share").onclick = async () => {
  const shared = state;
  const url = new URL(queryOf(state, data.edition, digest), location.href).href;
  try {
    if (navigator.share) {
      await navigator.share({ url });
      return;
    }
    await navigator.clipboard.writeText(url);
    if (shared === state) element("notice").textContent = "Lien copié.";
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
fromUrl();
element("fallback").hidden = true;
performance.mark("chart-ready");
