import { flags, footprintRatio } from "./format";
import { city } from "./city";
import {
  type Cell,
  type Country,
  type Data,
  type Product,
  type State,
  countries,
  country,
  countryScale,
  detailScale,
  fullScale,
  gapScale,
  metals,
  product,
  years,
} from "./model";

const numbers = new Intl.NumberFormat("en-GB");
const exact = ({ t, flags }: Cell, unit = "") =>
  t === null ? "Unavailable" : numbers.format(t) + unit + flag(flags);
const flag = (code: Cell["flags"]) => (code ? " (" + flags[code] + ")" : "");
const mt = (n: number) => (n / 1e6).toFixed(2);
const amount = (cell: Cell) =>
  cell.t === null ? "Unavailable" : mt(cell.t) + " Mt" + flag(cell.flags);
const pct = (n: number) => (100 * n).toFixed(1) + "%";
export const names = {
  copper: "copper ore",
  iron: "iron ore",
  aluminium: "bauxite and other aluminium ores",
  nickel: "nickel ore",
};

export function headline(s: State) {
  if (s.view === "countries")
    return "How does domestic mining compare with a country’s ore footprint?";
  return "How much ore is mined around the world to meet EU demand?";
}
export function introduction(data: Data, s: State) {
  if (s.view === "countries")
    return "Compare what mines produce inside a country with the ore mined worldwide to meet that country’s demand. Both figures cover all metal ores.";
  const { TOTAL } = product(data, s);
  const title = names[s.metal];
  return TOTAL.t === null
    ? `The EU total for ${title} is unavailable for ${s.year}.`
    : `In ${s.year}, EU demand accounted for an estimated <strong>${(TOTAL.t / 1e6).toFixed(1)} million tonnes</strong> of ${title}${flag(TOTAL.flags)}.`;
}
export function finding(data: Data, s: State) {
  const { gap } = product(data, s);
  const label = `<span class="ore-label">${metals[s.metal]} ore · ${s.year}</span>`;
  if (gap.t === null)
    return label + "A missing figure prevents this comparison.";
  if (gap.t === 0) return label + "Both estimates are equal.";
  const left = gap.t > 0;
  const quantity =
    s.metal === "nickel" || Math.abs(gap.t) < 100000
      ? numbers.format(Math.abs(gap.t)) + " tonnes"
      : mt(Math.abs(gap.t)) + " million tonnes";
  return (
    label +
    `${left ? "Construction" : "The three groups together"} accounted for <strong class="${left ? "construction" : "manufacturing"}">${quantity} more</strong> than ${left ? "the three manufacturing groups combined" : "construction"}${flag(gap.flags)}.`
  );
}
export function comparisonNote(data: Data, s: State) {
  if (s.metal === "nickel")
    return "Eurostat gives no uncertainty interval for these estimates. A small gap may be inconclusive.";
  if (s.metal !== "iron") return "";
  const iron = product(data, s);
  const copper = product(data, { ...s, metal: "copper" });
  if (
    iron.CPA_F.t === null ||
    copper.CPA_F.t === null ||
    iron.groups.t === null ||
    copper.groups.t === null
  )
    return "";
  const change = (n: number) =>
    n === 0
      ? "unchanged"
      : (Math.abs(n) < 10000
          ? numbers.format(Math.abs(n)) + " t"
          : mt(Math.abs(n)) + " Mt") + (n > 0 ? " more" : " less");
  return `Compared with copper ore, the iron ore footprint is ${change(iron.CPA_F.t - copper.CPA_F.t)} for construction and ${change(iron.groups.t - copper.groups.t)} for the three groups.`;
}
export function excavation(data: Data, s: State) {
  const row = product(data, s);
  const max = fullScale(data);
  const ref = product(data, { ...s, metal: "copper" });
  const comparison =
    s.metal === "iron" && ref.CPA_F.t !== null && ref.groups.t !== null;
  const ticks = comparison
    ? [ref.CPA_F, ref.groups]
        .map(
          (c, i) =>
            `<i class="copper-mark" style="left:${6 + 50 * i}%;top:${(100 * (200 + (240 * c.t!) / max)) / 440}%"></i>`,
        )
        .join("")
    : "";
  return `<div class="city">${city(row.CPA_F.t, row.groups.t, max, s.metal)}${ticks}</div>
  <div class="pit-labels"><div>Construction<b>${amount(row.CPA_F)}</b></div><div>Three manufacturing groups<b>${amount(row.groups)}</b></div></div>
  <p class="scale">${metals[s.metal]} · ${s.year} · Depth shows gross ore in steps of 10 million tonnes (Mt), from 0 to ${max / 1e6} Mt. The city is symbolic.</p>
  ${comparison ? `<p class="trace">Dashed lines show copper in ${s.year} · Construction ${amount(ref.CPA_F)} · Three groups ${amount(ref.groups)}.</p>` : ""}`;
}

export function zoomPanel(data: Data, s: State) {
  const max = detailScale(data, s.metal);
  const row = product(data, s);
  return `<p>${metals[s.metal]} close-up · 0 to ${max / 1e6} Mt</p><div class="inset">${[row.CPA_F, row.groups].map((cell, i) => `<div><div class="track">${cell.t === null ? "" : `<i style="height:${(100 * cell.t) / max}%"></i>`}</div>${i === 0 ? "Construction" : "Three groups"}<b>${amount(cell)}</b></div>`).join("")}</div>`;
}

export function breakdown(row: Product) {
  const cells = [row.CPA_F, row.groups, row.other];
  if (!row.TOTAL.t || cells.some((c) => c.t === null))
    return "<p>Shares require a positive total and all four product values.</p>";
  const shares = cells.map((c) => c.t! / row.TOTAL.t!);
  const labels = ["Construction", "Three groups", "Other final uses"];
  return `<div class="parts" aria-hidden="true">${shares.map((v) => `<i style="width:${v * 100}%"></i>`).join("")}</div>
  ${shares.map((v, i) => `<div class="key"><i></i>${labels[i]}<strong>${pct(v)}</strong></div>`).join("")}`;
}

function gapText(cell: Cell) {
  if (cell.t === null) return "Unavailable";
  if (!cell.t) return "Equal";
  return (
    (cell.t > 0 ? "Construction" : "Three groups") +
    " higher by " +
    numbers.format(Math.abs(cell.t)) +
    " t" +
    flag(cell.flags)
  );
}
export function historyPlot(data: Data, s: State, interactive = false) {
  const scale = gapScale(data, s.metal);
  const ticks = years(data);
  const gap = ticks.map((year) => product(data, { ...s, year }).gap);
  const above = gap.filter((c) => c.t !== null && c.t > 0).length;
  const below = gap.filter((c) => c.t !== null && c.t < 0).length;
  const summary =
    above === gap.length || below === gap.length
      ? `${above ? "Construction was" : "The three groups were"} higher in all ${gap.length} years.`
      : `Construction was higher in ${above} years and the three groups in ${below}.`;
  const midpoint = Math.floor(ticks.length / 2);
  const bars = gap
    .map((cell, i) => {
      const { t } = cell;
      const mark =
        t === null ? "missing" : t === 0 ? "tie" : t < 0 ? "below" : "above";
      const radio = interactive
        ? `<input type="radio" name="gap-year" value="${ticks[i]}" aria-label="${ticks[i]} · ${gapText(cell)}" ${ticks[i] === s.year ? "checked" : ""}>`
        : "";
      return `<div class="${ticks[i] === s.year ? "picked" : ""}">${radio}<i class="${mark}${t && Math.abs(t) < scale / 25 ? " tiny" : ""}" style="height:${(50 * Math.abs(t ?? 0)) / scale}%"></i></div>`;
    })
    .join("");
  return `<p><b>${metals[s.metal]} · ${ticks[0]}–${ticks.at(-1)}</b> · ${summary}</p>
  <div class="gap-label">Construction higher <span>+${scale / 1e6} Mt</span></div>
  <div class="gap-plot" ${interactive ? 'role="radiogroup" aria-label="Select year by difference"' : 'aria-hidden="true"'}>${bars}</div>
  <div class="gap-label">Three groups higher <span>−${scale / 1e6} Mt</span></div>
  <div class="endpoints"><span>${ticks[0]}</span><span>${ticks[midpoint]}</span><span>${ticks.at(-1)}</span></div>
  <p class="selected-gap"><b>${s.year}</b> · ${gapText(product(data, s).gap)}</p>`;
}

export function productTable(data: Data, s: State) {
  const row = product(data, s);
  const items = [
    ["Construction", row.CPA_F],
    ["Computers, electronics and optical products", row.CPA_C26],
    ["Electrical equipment", row.CPA_C27],
    ["Motor vehicles, trailers and semi-trailers", row.CPA_C29],
    ["Three manufacturing groups combined", row.groups],
    ["Other final uses", row.other],
    ["All final uses", row.TOTAL],
  ] as const;
  return `<table><caption>EU demand for ${names[s.metal]} · ${s.year} · tonnes</caption><tbody>${items.map(([name, cell]) => `<tr><th scope="row">${name}</th><td>${exact(cell)}</td></tr>`).join("")}</tbody></table>
  <table><caption>Annual difference in tonnes</caption><tbody>${years(data)
    .map(
      (year) =>
        `<tr><th scope="row">${year}</th><td>${gapText(product(data, { ...s, year }).gap)}</td></tr>`,
    )
    .join("")}</tbody></table>`;
}

export function countryFocus(data: Data, s: State) {
  const { DE, RMC } = country(data, s);
  const multiple = footprintRatio(RMC, DE);
  const text = multiple
    ? `<p>The footprint is ${multiple} domestic extraction. This ratio measures neither imports nor self-sufficiency.</p>`
    : "";
  return `<h2>${countries[s.country]} · ${s.year}</h2><dl><dt>Mined domestically</dt><dd>${exact(DE, " tonnes")}</dd><dt>Worldwide footprint</dt><dd>${exact(RMC, " tonnes")}</dd></dl>${text}`;
}

export function countryTable(data: Data, s: State) {
  const maximum = countryScale(data);
  const bar = (c: Cell) =>
    `<td>${exact(c)}<div class="national-track" aria-hidden="true">${c.t === null ? "" : `<i style="width:${(100 * c.t) / maximum}%"></i>`}</div></td>`;
  return `<table><caption>All metal ores · ${s.year} · tonnes<br/>Each bar runs from 0 to ${maximum / 1e6} million tonnes.</caption><thead><tr><th>Country</th><th>Mined domestically</th><th>Worldwide footprint</th></tr></thead><tbody>${(
    Object.keys(countries) as Country[]
  )
    .map((code) => {
      const { DE, RMC } = country(data, { ...s, country: code });
      return `<tr class="${s.country === code ? "selected" : ""}"><th scope="row">${countries[code]}</th>${bar(DE)}${bar(RMC)}</tr>`;
    })
    .join("")}</tbody></table>`;
}
