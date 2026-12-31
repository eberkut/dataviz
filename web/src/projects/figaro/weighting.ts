import { escapeText } from "../../lib/markup";
import { money, type Row, type Selection } from "./model";
import { industries } from "./state";

export function byOutput(rows: Row[]) {
  const total = rows.reduce((sum, row) => sum + row.outputBn, 0);
  const weighted = (value: (row: Row) => number) =>
    rows.reduce((sum, row) => sum + row.outputBn * value(row), 0) / total;
  return {
    domestic: weighted((r) => r.domestic),
    abroad: weighted((r) => r.eu + r.away),
    tax: weighted((r) => r.tax),
  };
}

export function weighting({ state, rows, mean }: Selection) {
  const weighted = byOutput(rows);
  const lead = (home: number, abroad: number) =>
    home > abroad ? "at home" : "abroad";
  const equal = lead(mean.domestic, mean.eu + mean.away);
  const outputLead = lead(weighted.domestic, weighted.abroad);
  const result =
    equal === outputLead
      ? `More value is added ${equal} under both measures.`
      : `More value is added ${equal} with equal weights, but ${outputLead} when weighted by output.`;
  const cell = (amount: number, higher: boolean) =>
    higher ? `<strong>${money(amount)}</strong>` : money(amount);
  const line = (
    label: string,
    value: number,
    weightedValue: number,
    side = "",
  ) =>
    `<tr><th scope="row">${label}</th><td>${cell(value, equal === side)}</td><td>${cell(weightedValue, outputLead === side)}</td></tr>`;

  return `<p><strong>${result}</strong></p><table>
    <caption>${escapeText(industries[state.industry])} · ${escapeText(state.year)} · per €100 of final demand</caption>
    <thead><tr><th scope="col">Value</th><th scope="col">Equal weights</th><th scope="col">By output</th></tr></thead>
    <tbody>
      ${line("At home", mean.domestic, weighted.domestic, "at home")}
      ${line("Abroad", mean.eu + mean.away, weighted.abroad, "abroad")}
      ${line("Net taxes", mean.tax, weighted.tax)}
    </tbody>
  </table>
  <p>Weighting by output gives larger producers more influence. A country’s share of annual industry output can differ from its share of EU final demand.</p>`;
}
