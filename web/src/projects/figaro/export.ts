import { escapeText } from "../../lib/markup";
import { colors, graphic } from "./charts";
import { traceScale, country, money, type Selection } from "./model";
import { parts, labels, cuts, orders } from "./state";
import {
  answer,
  output,
  focus,
  heading,
  leaders,
  rankingTitle,
  scope,
} from "./view";

function comparison(selection: Selection) {
  const { producer, state } = selection;
  // Keep the selected producer's leading five as context for a traced origin.
  const context = producer
    ? { ...selection, state: { ...state, origin: "" } }
    : selection;
  const rows = leaders(context);
  const trace = context.state.origin;
  return {
    title: trace ? "Value added in " + country(trace) : rankingTitle(context),
    rows: rows.map(({ code, value }) => ({
      label: country(code) + " · " + code,
      value,
    })),
  };
}

function account(selection: Selection) {
  const step = 36;
  const { producer, mean } = selection;
  const values = producer ?? mean;
  const context = producer
    ? "Annual output " +
      output(producer) +
      (producer.outputBn < 5 ? " · below €5bn" : "")
    : "Each country counts equally.";
  return `<text font-family="Georgia,serif" font-size="31" font-weight="bold">${heading(selection)}</text>
    ${parts
      .map(
        (
          key,
          i,
        ) => `<g transform="translate(0 ${(i + 1) * step})" fill="${colors[key]}">
      <text>${labels[key]}</text><text x="426" text-anchor="end" font-weight="bold">${money(values[key])}</text>
    </g>`,
      )
      .join("")}
    <path d="M0 ${4.5 * step}h426" stroke="#fff1df" opacity=".5"/>
    <text y="${5.3 * step}">Net product taxes</text><text x="426" y="${5.3 * step}" text-anchor="end">${money(values.tax)}</text>
    <text y="${6.3 * step}" font-size="20">${context}</text>`;
}

function connections(selection: Selection) {
  const { state, producer } = selection;
  const factor = traceScale(selection.rows, state.origin);
  const residual = producer
    ? producer.va.WRL_REST
    : selection.rows.reduce((sum, row) => sum + row.va.WRL_REST, 0) /
      selection.rows.length;
  const emphasis =
    focus(selection) ||
    (producer
      ? "Top five named foreign contributors, including ties"
      : "Each producer’s largest named foreign contribution");
  const second = comparison(selection);
  const note =
    state.origin && !producer
      ? "Producers ranked by value added in " +
        country(state.origin) +
        ". Ties use displayed cents."
      : "Rankings exclude home and the rest-of-world group. Ties use displayed cents.";
  return {
    emphasis: emphasis + (factor > 1 ? " · widths ×" + factor : ""),
    footer: Math.max(920, 570 + second.rows.length * 33 + 45),
    key: `<tspan fill="${colors.direct}">Inner ring · producers.</tspan> Outer ring · <tspan fill="${colors.eu}">EU</tspan> and <tspan fill="${colors.away}">non-EU</tspan> contributors`,
    note: note + " Rest-of-world group · " + money(residual) + ".",
    panel: `<g transform="translate(728 245)" font-size="23">${account(selection)}</g>
      <g transform="translate(728 570)">
        <text font-weight="bold" fill="${colors.home}">${second.title}</text>
        ${second.rows
          .map(
            (row, i) => `<g transform="translate(0 ${(i + 1) * 33})">
          <text>${row.label}</text>
          <text x="426" text-anchor="end">${escapeText(row.value)}</text></g>`,
          )
          .join("")}
      </g>`,
  };
}

function fold(selection: Selection) {
  const { state, producer, rows, mean } = selection;
  const pin = rows.find((row) => row.code === state.pin);
  const accounts = pin ? [producer, pin] : [producer];
  const { cut, order, part } = state;
  function line(
    y: number,
    label: string,
    value: (row: Selection["mean"]) => number,
    color = "#fff1df",
  ) {
    return `<g transform="translate(0 ${y})" fill="${color}">
      <text>${label}</text>
      ${accounts.map((row, i) => `<text x="${pin && !i ? 302 : 426}" text-anchor="end" font-weight="bold">${money(value(row ?? mean))}</text>`).join("")}
    </g>`;
  }
  return {
    emphasis: answer(selection),
    footer: 920,
    key: "Left of zero · inside the boundary. Right · suppliers beyond it",
    note: "Net product taxes can be negative. Add them to the four contributions for €100 before rounding.",
    panel: `${part ? `<text x="1154" y="140" text-anchor="end" fill="${colors[part]}">${labels[part]} highlighted</text>` : ""}
    <g transform="translate(728 246)">
      <text font-family="Georgia,serif" font-size="30" font-weight="bold">${cuts[cut]}</text>
      <text y="46" font-size="20">Per €100</text>
      ${accounts.map((row, i) => `<text x="${pin && !i ? 302 : 426}" y="46" text-anchor="end" fill="${i ? "#fff1df" : colors.home}">${row ? row.code : "Mean"}</text>`).join("")}
      ${line(88, cuts[cut], (row) => row[cut], colors.home)}
      <path d="M0 113h426M0 312h426" stroke="#fff1df" opacity=".5"/>
      ${parts.map((key, i) => line(153 + i * 43, labels[key], (row) => row[key], colors[key])).join("")}
      ${line(350, "Net product taxes", (row) => row.tax)}
      ${line(411, "Total at home", (row) => row.domestic)}
      ${line(452, "Total in EU", (row) => row.withinEU)}
      ${line(493, "Suppliers abroad", (row) => row.eu + row.away)}
      <g font-size="19">
        ${accounts.map((row, i) => `<text y="${541 + i * 28}">${row ? row.code + " · Annual output " + output(row) + (row.outputBn < 5 ? " *" : "") : "Each country counts equally."}</text>`).join("")}
        <text y="602">* Annual industry output below €5bn</text>
        <text y="635">Order · ${orders[order]}</text>
      </g>
    </g>`,
  };
}

export function chart(
  selection: Selection,
  url: string,
  digest: string,
): string {
  const { state } = selection;
  const title = "The Second Label · " + scope(state);
  const { emphasis, footer, key, note, panel } =
    state.view === "connections" ? connections(selection) : fold(selection);
  const lines = url.match(/.{1,101}/g)!;
  const height = footer + 245 + lines.length * 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}">
    <title>${title} · ${heading(selection)}</title><desc>${escapeText(url)}</desc>
    <rect width="1200" height="${height}" fill="#281b35"/>
    <g fill="#fff1df" font-family="Arial,sans-serif" font-size="23">
      <text x="46" y="77" font-family="Georgia,serif" font-size="65" font-weight="bold">The Second <tspan fill="${colors.direct}" font-style="italic">Label</tspan></text>
      <text x="1154" y="72" text-anchor="end" font-size="26" fill="${colors.home}">${scope(state)}</text>
      <text x="46" y="140" font-family="Georgia,serif" font-size="39">${state.view === "fold" ? "Value added by producers and suppliers" : "Foreign contributors"}</text>
      <text x="46" y="185" fill="${colors.home}" font-size="22">${escapeText(emphasis)}</text>
      <svg x="20" y="205" width="680" height="680">${graphic(selection)}</svg>
      ${panel}
      <g transform="translate(46 ${footer})" font-size="21">
        <path d="M0 -19H1108" stroke="#fff1df" opacity=".45"/>
        <text y="16">${key}. Width shows euros per €100 of final demand.</text>
        <text y="49">${note}</text>
        <text y="82">Industry averages at basic prices include indirect suppliers. They do not measure shipments or retail prices.</text>
        <text y="127" fill="${colors.home}">Eurostat FIGARO · 2026 edition · naio_10_fcp_ii4 · SHA-256 ${escapeText(digest.slice(0, 12))}</text>
        <text y="158">Author’s calculations. Eurostat is not responsible for these results or their interpretation.</text>
        <a href="${escapeText(url)}" fill="#fff1df">
          <text y="199" font-weight="bold">Explore this selection</text>
          ${lines.map((line, i) => `<text y="${228 + i * 24}" font-size="17" font-family="monospace">${escapeText(line)}</text>`).join("")}
        </a>
      </g>
    </g>
  </svg>`;
}
