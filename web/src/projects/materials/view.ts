import {
  categories,
  constructionComparison,
  metals,
  product,
  ranked,
  ratio,
  type Data,
  type Metal,
  type State,
} from "./model";
import { exact, furnitureNote, share, tonnes } from "./format";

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

export function excavation(data: Data, { year, metal, category }: State) {
  const pair = constructionComparison(data, year);
  if (metal !== "all" || category !== "CPA_F" || !pair)
    return "The EU’s footprint includes ore mined anywhere in the world to make the goods and services it buys, even when the finished product is imported.";
  return `In ${year}, EU construction accounted for ${Math.round(pair.construction / 1e6)} million tonnes of iron and copper ores alone. For motor vehicles and trailers, all metal ores together came to ${Math.round(pair.vehicles / 1e6)} million tonnes.`;
}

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
  const incomplete = rows.at(-1)!.cell.t === null;
  const positions = new Map(rows.map(({ code }, i) => [code, i + 1]));
  const groups = Map.groupBy(columns, ({ top }) => top);
  const rank = (code: typeof s.category) =>
    incomplete ? "" : `<em>${positions.get(code)}</em>`;
  const compact = Array.from(
    groups,
    ([code, ores]) => `<div>
    <strong>${code === null ? "Incomplete comparison" : categories[code]}</strong>
    ${code !== null && !incomplete && positions.get(code)! > 8 ? `<small>Rank ${positions.get(code)} for ${metals[s.metal].toLowerCase()}</small>` : ""}
    ${ores.map(({ metal }) => `<button data-leader="${metal}" aria-pressed="${s.metal === metal}">${metals[metal]}</button>`).join(" ")}
  </div>`,
  ).join("");
  const shown = rows.filter(
    ({ code }, i) => i < 8 || groups.has(code) || code === s.category,
  );
  const lo = Math.min(0, ...shown.map(({ cell }) => cell.t ?? 0));
  const hi = Math.max(0, ...shown.map(({ cell }) => cell.t ?? 0));
  const pos = (n: number) => (100 * (n - lo)) / (hi - lo || 1);
  const shareOfTotal = ratio(best.cell, total);
  const intro =
    shareOfTotal === null || incomplete
      ? `${metals[s.metal]} · ${s.year} · No complete comparison available.`
      : `${metals[s.metal]} · The EU footprint in ${s.year} was <strong>${tonnes(total)}</strong> of ore before refining. <strong>${categories[best.code]}</strong> ranked first at <strong>${tonnes(best.cell)}</strong> (${share(shareOfTotal)}).`;
  const gold = product(data, { ...s, metal: "gold" });
  const goldShare = share(ratio(gold.CPA_C31_32, gold.TOTAL));
  const chart = `<div class="matrix-head"><div><b>Final use · top eight</b><span>Million tonnes (Mt)</span></div>
 <div class="ore-head">${columns.map(({ metal }) => `<span data-ore="${metal}" class="${s.metal === metal ? "active" : ""}">${oreNames[metal]}</span>`).join("")}</div></div>
 ${shown
   .map(({ code, cell }, index) => {
     const t = cell.t ?? 0;
     const extra = index >= 8;
     return `${index === 8 ? '<div class="rank-break"><span class="dots-key">Other ore leaders or selected use</span><span class="compact-only">Your selection</span></div>' : ""}
     <div class="matrix-row${extra ? " extra" : ""}">
 <button class="use" data-use="${code}" aria-pressed="${s.category === code}">
 <span>${rank(code)}${categories[code]}</span><span class="track"><i style="left:${Math.min(pos(0), pos(t))}%;width:${Math.abs(pos(t) - pos(0))}%"></i></span>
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
   .join("")}
   <div class="compact-only leaders"><h3>Leading use by ore in ${s.year}</h3>${compact}</div>`;
  const selected = categories[s.category];
  const details = columns
    .map(
      ({ metal, row, top }) =>
        `<tr><th scope="row">${metals[metal]}</th><td>${share(ratio(row[s.category], row.TOTAL))}</td><td>${top === null ? "—" : categories[top]}</td></tr>`,
    )
    .join("");
  return {
    intro: s.metal === "gold" ? intro + " " + furnitureNote : intro,
    chart,
    goldShare,
    details: `<table><caption>${selected} · share of each ore’s EU footprint in ${s.year}</caption><thead><tr><th>Ore</th><th>Share</th><th>Leading use</th></tr></thead><tbody>${details}</tbody></table>`,
    table: `<table><caption>${metals[s.metal]} · EU · ${s.year}${incomplete ? " · Incomplete ranking" : ""}</caption><thead><tr><th>Rank</th><th>Final use</th><th>Tonnes</th><th>Share</th></tr></thead><tbody>${rows.map(({ code, cell }) => `<tr data-row="${code}" class="${code === s.category ? "selected" : ""}"><td>${incomplete ? "—" : positions.get(code)}</td><th scope="row">${categories[code]}</th><td>${exact(cell)}</td><td>${share(ratio(cell, total))}</td></tr>`).join("")}</tbody></table>`,
  };
}
