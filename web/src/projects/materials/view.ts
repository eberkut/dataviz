import {
  categories,
  metals,
  product,
  ranked,
  ratio,
  type Cell,
  type Data,
  type Metal,
  type State,
} from "./model";
import { flags } from "./format";

const number = new Intl.NumberFormat("en-GB");
export function exact(c: Cell, unit = "") {
  return (
    (c.t === null ? "Unavailable" : number.format(c.t) + unit) +
    (c.flags ? " (" + flags[c.flags] + ")" : "")
  );
}
export function share(f: number | null) {
  if (f === null) return "—";
  if (f && Math.abs(f) < 0.0005)
    return f.toLocaleString("en-GB", {
      style: "percent",
      maximumSignificantDigits: 1,
    });
  return (100 * f).toFixed(1) + "%";
}
function tonnes(c: Cell) {
  if (c.t === null) return "—";
  return (
    (Math.abs(c.t) < 10000
      ? number.format(c.t) + " t"
      : (c.t / 1e6).toFixed(2) + " Mt") +
    (c.flags ? " (" + flags[c.flags] + ")" : "")
  );
}
const oreNames = {
  copper: "Copper",
  iron: "Iron",
  gold: "Gold",
  other: "Other¹",
  aluminium: "Aluminium",
  zinc: "Zinc",
  nickel: "Nickel",
  silver: "Silver",
  platinum: "Platinum²",
  uranium: "Uranium³",
  lead: "Lead",
  tin: "Tin",
} satisfies Record<Exclude<Metal, "all">, string>;
const minerals = Object.keys(oreNames) as (keyof typeof oreNames)[];

export function overview(data: Data, s: State) {
  const rows = ranked(data, s);
  const total = product(data, s).TOTAL;
  const columns = minerals.map((metal) => {
    const state = { ...s, metal };
    const row = product(data, state);
    const ranking = ranked(data, state);
    const top = ranking.at(-1)!.cell.t === null ? null : ranking[0].code;
    return { metal, row, top };
  });
  const best = rows[0];
  const leaders = new Set(columns.map(({ top }) => top));
  const incomplete = rows.at(-1)!.cell.t === null;
  const shown = rows.filter(
    ({ code }, i) => i < 8 || leaders.has(code) || code === s.category,
  );
  const lo = Math.min(0, ...shown.map(({ cell }) => cell.t ?? 0));
  const hi = Math.max(0, ...shown.map(({ cell }) => cell.t ?? 0));
  const pos = (n: number) => (100 * (n - lo)) / (hi - lo || 1);
  const shareOfTotal = ratio(best.cell, total);
  const leadCount = columns.filter(({ top }) => top === best.code).length;
  const intro =
    shareOfTotal === null || incomplete
      ? `${metals[s.metal]} · ${s.year} · No complete comparison available.`
      : `${metals[s.metal]} · In ${s.year}, EU demand accounted for <strong>${tonnes(total)}</strong> of ore before refining. <strong>${categories[best.code]}</strong> ranked first at <strong>${tonnes(best.cell)}</strong> (${share(shareOfTotal)}).`;
  const gold = product(data, { ...s, metal: "gold" });
  const goldShare = share(ratio(gold.CPA_C31_32, gold.TOTAL));
  const chart = `<div class="matrix-head"><div><b>Final use</b><span>Million tonnes (Mt)</span></div>
 <div class="ore-head">${columns.map(({ metal }) => `<span data-ore="${metal}" class="${s.metal === metal ? "active" : ""}">${oreNames[metal]}</span>`).join("")}</div></div>
 ${shown
   .map(({ code, cell }) => {
     const t = cell.t ?? 0;
     return `<div class="matrix-row">
 <button class="use" data-use="${code}" aria-pressed="${s.category === code}">
 <span>${categories[code]}</span><span class="track"><i style="left:${Math.min(pos(0), pos(t))}%;width:${Math.abs(pos(t) - pos(0))}%"></i></span>
 <b>${tonnes(cell)}</b></button>
 <div class="dots">${columns
   .map(({ metal, row, top }) => {
     const pct = ratio(row[code], row.TOTAL);
     const leader = top === code && pct !== null;
     const label = `${metals[metal]} · ${categories[code]} · ${share(pct)} · ${exact(row[code], " t")}`;
     return `<button data-ore="${metal}" data-use="${code}" aria-label="${label}" tabindex="${code === s.category && metal === (s.metal === "all" ? minerals[0] : s.metal) ? 0 : -1}" class="${leader ? "winner" : ""} ${s.metal === metal ? "active" : ""}">
 ${pct === null ? "—" : pct <= 0 ? (pct < 0 ? "−" : "0") : `<i style="width:${100 * Math.sqrt(pct)}%"></i>`}</button>`;
   })
   .join("")}</div></div>`;
   })
   .join("")}`;
  const selected = categories[s.category];
  const details = columns
    .map(
      ({ metal, row, top }) =>
        `<tr><th scope="row">${metals[metal]}</th><td>${share(ratio(row[s.category], row.TOTAL))}</td><td>${top === null ? "—" : categories[top]}</td></tr>`,
    )
    .join("");
  return {
    intro,
    leadCount: incomplete ? null : leadCount,
    leader: incomplete ? null : categories[best.code].toLowerCase(),
    chart,
    goldShare,
    details: `<table><caption>${selected} · share of each ore’s EU footprint in ${s.year}</caption><thead><tr><th>Ore</th><th>Share</th><th>Leading use</th></tr></thead><tbody>${details}</tbody></table>`,
    table: `<table><caption>${metals[s.metal]} · EU · ${s.year}${incomplete ? " · Incomplete ranking" : ""}</caption><thead><tr><th>Final use</th><th>Tonnes</th><th>Share</th></tr></thead><tbody>${rows.map(({ code, cell }) => `<tr data-row="${code}" class="${code === s.category ? "selected" : ""}"><th scope="row">${categories[code]}</th><td>${exact(cell)}</td><td>${share(ratio(cell, total))}</td></tr>`).join("")}</tbody></table>`,
  };
}
