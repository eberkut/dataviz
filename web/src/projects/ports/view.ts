import { escapeText } from "../../lib/markup";
import {
  countryName,
  crossover,
  quarter,
  type Row,
  type Selection,
  type Summary,
} from "./model";

const numbers = new Intl.NumberFormat("en-GB");
export const volume = (v: number) => numbers.format(v);
export const share = (value: number | null, digits = 2) =>
  value === null
    ? "—"
    : digits === 2 && value > 0 && value.toFixed(2) === "0.00"
      ? "<0.01%"
      : value.toFixed(digits) + "%";

// Show more precision only where rounding would turn a lead into a tie.
export function directions({
  arriving,
  departing,
}: ReturnType<typeof quarter>) {
  let digits = 2;
  while (
    arriving !== departing &&
    share(arriving, digits) === share(departing, digits)
  )
    digits++;
  return {
    arriving: share(arriving, digits),
    departing: share(departing, digits),
  };
}
export const name = (row: Row) => row.name + " · " + row.country;

// Publisher-supplied labels only appear in text nodes.

export const exampleLabel = (a: Row, b: Row) =>
  `Compare ${name(a)} and ${name(b)} →`;

export function sample(s: Selection) {
  const size = s.state.history ? s.panelSize : s.rows.length;
  return (
    size +
    (size === 1 ? " port" : " ports") +
    (s.state.history ? " every year" : "")
  );
}

export function focus(s: Selection) {
  return s.state.history
    ? s.history.find((item) => item.year === s.state.year)!
    : s;
}

export function area({ country, scope }: Selection["state"]) {
  return country
    ? countryName(country)
    : scope === "eu"
      ? "EU countries"
      : "All reporting countries";
}

export function introduction(s: Selection) {
  const { summary, alternative } = focus(s);
  const { state } = s;
  if (!summary || !alternative) return "";
  const [traffic, average] =
    state.weight === "pooled" ? [summary, alternative] : [alternative, summary];
  const count = state.history ? s.panelSize : s.rows.length;
  const ports = count === 1 ? "one port" : `${count} ports`;
  const panel = state.history ? " that qualified every year" : "";
  const lead = `${escapeText(area(state))} · In ${state.year}, empty containers accounted for <strong>${escapeText(share(traffic.overall))}</strong> of the capacity handled at ${ports}${panel}.`;
  return count === 1
    ? lead
    : lead +
        ` With equal weight for each port, the share was <strong>${escapeText(share(average.overall))}</strong>.`;
}

function historyFinding(s: Selection) {
  if (!s.panelSize)
    return "No port qualifies every year. Try a lower minimum or a wider area.";
  const pooled = s.state.weight === "pooled";
  const traffic = s.history.filter(
    (item) => (pooled ? item.summary : item.alternative)!.gap < 0,
  );
  const equal = s.history.filter(
    (item) => (pooled ? item.alternative : item.summary)!.gap < 0,
  );
  const n = s.history.length;
  if (!traffic.length && !equal.length)
    return "The empty share was never higher on departure than on arrival.";
  if (traffic.length === n && equal.length === n)
    return "Departures had the higher empty share every year.";
  const pooledYear = crossover(s, "pooled");
  const equalYear = crossover(s, "equal");
  if (pooledYear && equalYear) {
    if (pooledYear === equalYear)
      return `Departures first had the higher empty share in ${pooledYear}.`;
    return `Across the same ${s.panelSize} ports, departures first had the higher empty share in ${pooledYear} when weighted by traffic and in ${equalYear} when each port counted equally.`;
  }
  return `Departures had the higher empty share in ${traffic.length} of ${n} years by traffic and ${equal.length} of ${n} years when each port counted equally.`;
}

export function finding(s: Selection) {
  if (s.state.history) return historyFinding(s);
  if (!s.rows.length)
    return "No ports qualify. Try a lower minimum, a different year or a wider area.";
  if (s.rows.length === 1) {
    const row = s.rows[0];
    const pair = directions(row);
    return `At ${name(row)}, the empty share was ${pair.arriving} on arrival and ${pair.departing} on departure.`;
  }
  if (!s.state.split)
    return "The overall share includes both arrivals and departures.";
  if (reversal(s)) {
    const traffic = s.state.weight === "pooled" ? s.summary! : s.alternative!;
    const [a, b] = s.rows.toSorted((x, y) => y.total - x.total);
    if (
      s.rows.length > 2 &&
      a.gap * traffic.gap > 0 &&
      b.gap * traffic.gap > 0
    ) {
      const percent = Math.round((100 * (a.total + b.total)) / traffic.total);
      const side = traffic.gap > 0 ? "arrival" : "departure";
      return `${name(a)} and ${name(b)} handled ${percent}% of the traffic but count as just two of ${s.rows.length} ports in the average. Both had higher empty shares on ${side}.`;
    }
  }
  const count = s.rows.filter((row) => Math.abs(row.gap) >= 20).length;
  if (!count)
    return "At every port, arriving and departing empty shares differ by less than 20 percentage points.";
  return `At ${count} of ${s.rows.length} ports, the gap between arriving and departing empty shares is at least 20 percentage points.`;
}

export function reversal(s: Selection) {
  const { summary, alternative } = focus(s);
  if (!summary || !alternative || summary.gap * alternative.gap >= 0) return "";
  const gap = s.state.weight === "equal" ? summary.gap : alternative.gap;
  const [average, traffic] =
    gap > 0 ? ["Arrivals", "departures"] : ["Departures", "arrivals"];
  const count = s.rows.filter((row) => row.gap * gap > 0).length;
  const context =
    !s.state.history && count > s.rows.length / 2
      ? `at ${count} of ${s.rows.length} ports`
      : "when each port counts equally";
  const size = s.state.history ? s.panelSize : s.rows.length;
  return `${average} have the higher empty share ${context}. Across all ${size} ports combined, ${traffic} have the higher share.`;
}

export function summary(s: Selection) {
  const { summary, alternative } = focus(s);
  if (!summary || !alternative) return "";
  function line(role: string, rates: Summary, equal: boolean) {
    const pair = directions(rates);
    const label = equal ? "Average of ports" : "All traffic";
    return `<div class="${role}"><span>${label} · ${s.state.year}</span><span><b>${escapeText(share(rates.overall))}</b> overall</span><span><b>${escapeText(pair.arriving)}</b> arriving</span><span><b>${escapeText(pair.departing)}</b> departing</span></div>`;
  }
  const equal = s.state.weight === "equal";
  return (
    line("current", summary, equal) + line("alternative", alternative, !equal)
  );
}

export function readout(row: Row) {
  const pair = directions(row);
  return `${name(row)} · ${share(row.overall)} overall · ${pair.arriving} arriving · ${pair.departing} departing · ${volume(row.total)} TEU`;
}

export function comparison(row: Row) {
  const [a, i, d, o] = row.counts;
  const pair = directions(row);
  function line(
    label: string,
    rate: number,
    text: string,
    empty: number,
    total: number,
  ) {
    return `<div><b>${label}</b><span>${escapeText(text)}</span><i style="--width:${rate}%" aria-hidden="true"></i><span>${volume(empty)} of ${volume(total)} TEU empty</span></div>`;
  }
  return `<h3>${escapeText(name(row))}</h3><p>${countryName(row.country)} · ${volume(row.total)} TEU · ${escapeText(share(row.overall))} empty</p>
  ${line("Arriving", row.arriving, pair.arriving, i, a)}${line("Departing", row.departing, pair.departing, o, d)}${row.discrepancy ? `<p>${escapeText(row.discrepancy)}</p>` : ""}`;
}

export function register(s: Selection) {
  function cells(r: Summary) {
    const pair = directions(r);
    return `<td>${escapeText(share(r.overall))}</td><td>${escapeText(pair.arriving)}</td><td>${escapeText(pair.departing)}</td><td>${volume(r.total)}</td>`;
  }
  const lines = s.state.history
    ? s.history.map(({ year, summary }) =>
        summary ? `<tr><th scope="row">${year}</th>${cells(summary)}</tr>` : "",
      )
    : s.rows.map(
        (row) =>
          `<tr><th scope="row">${escapeText(name(row))}</th>${cells(row)}</tr>`,
      );
  return lines.join("");
}

export function quarters(row: Row, years: number[]) {
  let arriving = 0;
  let departing = 0;
  let comparable = 0;
  const lines = years
    .map((year) => {
      const values = row.years[year];
      if (!values)
        return `<tr><th scope="row">${year}</th><td colspan="3">No complete year</td></tr>`;
      return values
        .map((v, index) => {
          const pair = directions(quarter(v));
          const [a, i, d, o] = v;
          const diff = i * d - o * a;
          if (a && d) comparable++;
          if (diff > 0) arriving++;
          if (diff < 0) departing++;
          const side = diff > 0 ? "inbound" : diff < 0 ? "outbound" : "";
          return `<tr class="${side}"><th scope="row">${year} Q${index + 1}</th><td>${escapeText(pair.arriving)}</td><td>${escapeText(pair.departing)}</td><td>${volume(v[0] + v[2])}</td></tr>`;
        })
        .join("");
    })
    .join("");
  const description = comparable
    ? `Higher on arrival in ${arriving} of ${comparable} comparable quarters, higher on departure in ${departing}. Ties: ${comparable - arriving - departing}.`
    : "No quarter with traffic in both directions.";
  const label = `quarters-${row.code}`;
  return `<div><h3 id="${label}">${escapeText(name(row))}</h3><p>${description}</p>
  <div class="scroll" tabindex="0" role="region" aria-labelledby="${label}">
  <table aria-labelledby="${label}"><thead><tr><th>Quarter</th><th>In</th><th>Out</th><th>TEU</th></tr></thead><tbody>${lines}</tbody></table></div></div>`;
}
