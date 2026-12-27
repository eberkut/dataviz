import { escapeText } from "../../lib/markup";
import { fold, colors, span } from "./charts";
import {
  select,
  type Data,
  country,
  money,
  trace,
  contribution,
  type Selection,
  type Row,
} from "./model";
import { labels, parts, industries, type State } from "./state";

export function scope({ industry, year }: State) {
  return industries[industry] + " · " + year;
}
export function question({ view }: Pick<State, "view">) {
  return view === "fold"
    ? "Where is the value created?"
    : "Which foreign countries contribute most?";
}
export function heading({ producer }: Selection) {
  return producer ? country(producer.code) : "Average across 27 countries";
}
export function output(row: Row) {
  return row.outputBn < 1
    ? money(row.outputBn * 1000) + "m"
    : money(row.outputBn) + "bn";
}
export function guide({ state, producer }: Selection) {
  if (state.view === "fold")
    return "Each strip shows value added per €100 of final demand. Net product taxes are separate. * Industry output below €5bn.";
  const links = state.origin
    ? country(state.origin) + "’s contribution to each foreign producer"
    : producer
      ? "Top five for " + country(producer.code) + ", including ties"
      : "Each producer’s largest named foreign contributor";
  return links + ". Wider links mean more euros per €100.";
}
export function leaders({ rows, state, producer }: Selection) {
  const contributors = state.origin
    ? trace(rows, state.origin)
    : producer?.foreign;
  if (contributors)
    return contributors
      .filter((f) => f.rank <= 5)
      .map((f) => ({
        code: f.code,
        value: contribution(f.amount) + (f.tied ? " (tie)" : ""),
      }));
  const counts = new Map<string, number>();
  for (const row of rows)
    for (const item of row.foreign) {
      if (item.rank > 1) break;
      counts.set(item.code, (counts.get(item.code) ?? 0) + 1);
    }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code, n]) => ({ code, value: n + " of " + rows.length }));
}
export function rankingTitle({ producer, state }: Selection) {
  if (state.origin)
    return "Largest contributions from " + country(state.origin);
  return producer
    ? "Top contributors to " + country(producer.code)
    : "How often each country leads";
}
export function detail({ producer, state }: Selection) {
  if (!producer)
    return "Each country counts equally, regardless of industry size.";
  return (
    (state.view === "fold" && state.pin
      ? country(producer.code) + " output "
      : "Annual output ") +
    output(producer) +
    (producer.outputBn < 5 ? " (below €5bn)." : ".") +
    (state.view === "connections" && state.origin
      ? " Rest-of-world group for " +
        country(producer.code) +
        ": " +
        money(producer.va.WRL_REST) +
        "."
      : "")
  );
}
export function focus({ state, producer, rows }: Selection) {
  if (state.view === "connections") {
    if (!state.origin) return "";
    const origin = country(state.origin);
    if (producer)
      return `${origin} → ${country(producer.code)} · ${contribution(producer.va[state.origin])}`;
    const count = rows.filter((row) => row.code !== state.origin).length;
    return `${origin} · ${count} foreign producers`;
  }
  const part = state.part;
  if (!part) return "";
  const ordered = rows.toSorted((a, b) => b[part] - a[part]);
  const low = ordered.at(-1)!;
  const high = ordered[0];
  return `${labels[part]} · ${country(low.code)} ${money(low[part])} to ${country(high.code)} ${money(high[part])}`;
}

export function ledger({ rows, state }: Selection, interactive = false) {
  const disabled = interactive ? "" : " disabled";
  const { origin, sort, desc, producer } = state;
  const columns: Partial<Record<State["sort"], string>> = {
    country: "Producer country",
    ...labels,
    tax: "Net taxes",
    domestic: "Total at home",
    withinEU: "Total in EU",
    outputBn: "Output",
  };
  if (origin) columns.origin = "From " + country(origin);
  const headers = Object.entries(columns).map(([key, title]) => {
    const order =
      key === sort ? ` aria-sort="${desc ? "descending" : "ascending"}"` : "";
    const indicator = key === sort ? (desc ? "↓" : "↑") : "↕";
    const label =
      key === "country"
        ? `<span>${title}</span><span aria-hidden="true">By name</span>`
        : title;
    return `<th scope="col"${order}><button${disabled} id="sort-${key}" data-sort="${key}">${label} ${indicator}</button></th>`;
  });
  const measures = [...parts, "tax", "domestic", "withinEU"] as const;
  const body = rows.map((r) => {
    const cells = measures.map((k) => `<td>${money(r[k])}</td>`);
    cells.push(`<td>${output(r)}${r.outputBn < 5 ? " *" : ""}</td>`);
    if (origin)
      cells.push(
        `<td>${r.code === origin ? "Home" : escapeText(contribution(r.va[origin]))}</td>`,
      );
    return `<tr${r.code === producer ? ' class="chosen"' : ""}>
      <th scope="row"><button${disabled} id="account-${r.code}" data-country="${r.code}"><span>${country(r.code)} · </span>${r.code}</button></th>
      ${cells.join("")}</tr>`;
  });
  return `<caption>${scope(state)} · euros per €100 of final demand</caption>
    <thead><tr>${headers.join("")}</tr></thead><tbody>${body.join("")}</tbody>`;
}

export function originsTable(row: Row) {
  const body = row.foreign.map(
    (f) => `<tr>
    <td>${f.rank}${f.tied ? " (tie)" : ""}</td>
    <th scope="row">${country(f.code)} · ${f.code}</th><td>${escapeText(contribution(f.amount))}</td>
  </tr>`,
  );
  return `<caption>Value added at home · ${money(row.domestic)}. Rest-of-world group · ${money(row.va.WRL_REST)}.</caption>
    <thead><tr><th>Rank</th><th>Foreign country</th><th>Per €100</th></tr></thead>
    <tbody>${body.join("")}</tbody>`;
}

// Group the wheel’s links by contributor so readers can find every producer
// behind a count. In a trace, compare amounts from the same origin instead.
export function connectionsTable({ rows, state: { origin } }: Selection) {
  const links = origin
    ? trace(rows, origin).map(({ code, amount }) => ({
        producer: code,
        code: origin,
        amount,
        group: null,
      }))
    : rows
        .flatMap((row) =>
          row.foreign
            .filter((f) => f.rank === 1)
            .map((f) => ({
              producer: row.code,
              code: f.code,
              amount: f.amount,
              group: row.va.WRL_REST > f.amount ? row.va.WRL_REST : null,
            })),
        )
        .sort(
          (a, b) =>
            country(a.code).localeCompare(country(b.code), "en") ||
            country(a.producer).localeCompare(country(b.producer), "en"),
        );
  const body = links
    .map(
      ({ producer, code, amount, group }) =>
        `<tr><th scope="row"><button data-country="${producer}">${country(producer)}</button></th>
    <td><span>${country(code)} <b>${escapeText(contribution(amount))}</b></span>
    ${group ? `<small>Rest of world <b>${money(group)}</b></small>` : ""}</td></tr>`,
    )
    .join("");
  return `<caption>${origin ? "Value added in " + country(origin) : "Leading named countries, including ties. The rest-of-world group appears when larger"}. Per €100 of final demand.</caption>
    <thead><tr><th scope="col">Producer</th><th scope="col">Contributor and amount</th></tr></thead><tbody>${body}</tbody>`;
}

export function answer(selection: Selection) {
  const { producer, state, mean } = selection;
  const amount = producer ?? mean;
  if (state.view === "fold") {
    const pin = selection.rows.find((r) => r.code === state.pin);
    const key = state.part || state.cut;
    const label = state.part ? labels[state.part] : boundaries[state.cut][0];
    const who = producer
      ? country(producer.code)
      : "27 countries, equal weight";
    if (pin)
      return `${label} per €100 · ${who} ${money(amount[key])} / ${country(pin.code)} ${money(pin[key])}`;
    if (!state.part && state.cut === "domestic")
      return `${who} · Per €100 of final demand · ${money(amount.domestic)} at home, ${money(amount.eu + amount.away)} abroad, ${money(amount.tax)} net taxes.`;
    return `${who} · ${label} · ${money(amount[key])} per €100 of final demand`;
  }
  if (state.origin) {
    const source = country(state.origin);
    if (producer)
      return `${source} adds ${contribution(producer.va[state.origin], true)} per €100 of final demand for output from ${country(producer.code)}.`;
    const ties = trace(selection.rows, state.origin).filter(
      (item) => item.rank === 1,
    );
    const first = ties[0];
    const value = contribution(first.amount, true);
    if (ties.length > 1)
      return `${source} · ${ties.length} producers tie for the largest contribution at ${value} per €100 after rounding.`;
    return `${source} adds the most to output from ${country(first.code)} · ${value} per €100.`;
  }
  const [first] = leaders(selection);
  if (producer)
    return `${country(producer.code)} · ${country(first.code)} leads among named foreign contributors with ${first.value} per €100.`;
  return `Among named foreign contributors, ${country(first.code)} leads in ${first.value} producer countries.`;
}

export function residual({ producer, rows, state }: Selection) {
  if (state.origin)
    return (
      "Producers ranked by value added in " +
      country(state.origin) +
      " per €100 of final demand."
    );
  if (producer)
    return `The rest-of-world group adds ${money(producer.va.WRL_REST)}. It combines several economies, so it has no rank.`;
  const higher = rows.filter((r) => r.va.WRL_REST > r.foreign[0].amount).length;
  return `The rest-of-world group is excluded. It exceeds the top named contributor in ${higher} of 27 accounts.`;
}

export function across(data: Data, state: State) {
  return Object.entries(industries)
    .map(([industry, name]) => {
      const selection = select(data, {
        ...state,
        industry,
        origin: "",
        sort: "country",
      });
      const row = selection.producer ?? selection.mean;
      const [first] = leaders(selection);
      const abroad = row.eu + row.away;
      return `<button data-industry="${industry}" aria-pressed="${state.industry === industry}">
 <span>${name}${selection.producer && selection.producer.outputBn < 5 ? " *" : ""}</span>
 <span class="meter" style="--amount:${abroad}%">${money(abroad)}</span>
 <span>${country(first.code)} · ${escapeText(first.value)}</span></button>`;
    })
    .join("");
}

export const boundaries = {
  direct: ["Producer", "Suppliers"],
  domestic: ["At home", "Abroad"],
  withinEU: ["Within EU", "Outside EU"],
};

export function weave(selection: Selection, interactive = false) {
  const { state } = selection;
  return fold(selection)
    .map(({ row, inside, amount, start }) => {
      const chosen = row.code === state.producer;
      const pinned = row.code === state.pin;
      const small = row.outputBn < 5;
      const title = country(row.code);
      const label = [
        title + " · " + row.code,
        boundaries[state.cut][0] + " " + money(inside),
        ...parts.map((k) => labels[k] + " " + money(row[k])),
      ];
      if (small) label.push("Output below €5bn");
      if (pinned) label.push("Comparison country");
      return `<button class="strip${pinned ? " pinned" : ""}" id="strip-${row.code}" data-producer="${row.code}" aria-pressed="${chosen}" aria-describedby="values-${row.code}"${interactive ? "" : " disabled"}>
      <span><span class="long">${title}</span><span class="short">${row.code}</span>${small ? " *" : ""}</span>
      <span class="track"><span class="tape" style="left:${start}%">${parts.map((k) => `<i style="width:${(100 * row[k]) / span}%;background-color:${colors[k]}"${state.part && state.part !== k ? ' class="muted"' : ""}></i>`).join("")}</span></span>
      <b>${money(amount)}</b></button><span hidden id="values-${row.code}">${label.join(", ")}</span>`;
    })
    .join("");
}
