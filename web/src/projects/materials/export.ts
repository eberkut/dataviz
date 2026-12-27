import { escapeText } from "../../lib/markup";
import { comparison } from "./history";
import { countryGroup, countryRows } from "./national";
import { flags, footprintRatio, furnitureNote, share } from "./format";
import {
  type Cell,
  type Data,
  type State,
  categories,
  countries,
  country,
  countryScale,
  firstYear,
  metals,
  product,
  ranked,
  ratio,
} from "./model";

const ink = "#172f32";
const teal = "#00685e";
const clay = "#a63d1a";
const paper = "#faf6ea";
const gold = "#efdbab";
const number = (v: number) => v.toLocaleString("en-GB");
const value = (c: Cell) => (c.t === null ? "Unavailable" : number(c.t));
const suffix = (c: Cell) => (c.flags ? " · " + flags[c.flags] : "");

// Keep the origin inside the chart when a final use has a negative adjustment.
function scale(cells: Cell[], length: number) {
  const values = cells.map((cell) => cell.t ?? 0);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const position = (t: number) => ((t - low) * length) / (high - low || 1);
  return { low, high, position };
}

function history(data: Data, s: State) {
  const { other, ticks: shares, plot, selected, series } = comparison(data, s);
  const selectedCell = selected.cell;
  const step = 900 / series.length;
  const { low, high, position } = scale(
    series.map(({ cell }) => cell),
    198,
  );
  const origin = position(0);
  const bars = series
    .map(({ year, cell }, i) => {
      const selected = year === s.year;
      const h = position(cell.t ?? 0) - origin;
      const mark =
        cell.t === null
          ? '<text y="-10">—</text>'
          : cell.t === 0
            ? '<circle r="4"/>'
            : `<rect x="${-step / 3}" y="${Math.min(-h, 0)}" width="${(2 * step) / 3}" height="${Math.abs(h)}" fill="${h < 0 ? clay : teal}"/>`;
      return `<g transform="translate(${240 + step * (i + 0.5)} 0)">
        <title>${year} · ${value(cell)}${suffix(cell)}</title>
        ${selected ? `<rect x="${-step / 2}" y="-210" width="${step}" height="266" fill="${gold}"/>` : ""}
        <g transform="translate(0 ${-origin})">${mark}</g>
        <text y="28" font-weight="${selected ? "bold" : "normal"}">${year}</text>
        <text y="50">${cell.flags}</text>
      </g>`;
    })
    .join("");
  const ticks = [...new Set([high, 0, low])].filter(
    (t) => t === 0 || Math.abs(position(t) - origin) >= 26,
  );
  return `<text x="60" y="-636" font-size="29" font-weight="bold">Share of the EU footprint each year</text>
    <g font-size="23" font-weight="bold">
      <text x="60" y="-597" fill="${teal}">● ${escapeText(categories[s.category])} · ${share(selected.a)}</text>
      <text x="60" y="-563" fill="${clay}">■ ${escapeText(categories[other])} · ${share(selected.b)}</text>
    </g>
    <text x="60" y="-530" font-size="21">Shares for ${s.year}. The squares show the largest other use in ${data.latestCommonYear}.</text>
    <g transform="translate(240 -500)">
      ${shares.map((tick, i) => `<text x="-18" y="${7 + 90 * i}" text-anchor="end" font-size="22">${Math.round(tick * 100)}%</text>`).join("")}
      ${plot}
    </g>
    <text x="60" y="-279" font-size="25" font-weight="bold">${escapeText(categories[s.category])}</text>
    <text x="60" y="-242">Gross tonnes by year</text>
    <text x="1140" y="-242" text-anchor="end" font-weight="bold">${s.year} · ${value(selectedCell)}${suffix(selectedCell)}</text>
    <g text-anchor="middle" font-size="${Math.min(20, step / 2.5)}">${bars}</g>
    ${ticks
      .map(
        (tick) => `<g transform="translate(0 ${-position(tick)})">
      <text x="222" y="7" text-anchor="end" font-size="22">${number(tick)}</text>
      <path d="M240 0H1140" stroke="${ink}" opacity="${tick === 0 ? 1 : 0.25}"/></g>`,
      )
      .join("")}
    <text x="60" y="86" font-size="21">Tonnage bars · — unavailable · dot = zero · e = estimated · i = imputed</text>
    <text x="60" y="120" font-size="21">Inventory changes and transactions in valuables can give a final use a negative contribution.</text>`;
}

function products(data: Data, s: State) {
  const { TOTAL } = product(data, s);
  const all = ranked(data, s);
  const title =
    all.at(-1)!.cell.t === null
      ? "Highest reported final uses (incomplete data)"
      : "Top eight final uses";
  const rows = all.filter(({ code }, i) => i < 8 || code === s.category);
  const { position } = scale(
    rows.map(({ cell }) => cell),
    348,
  );
  const zero = position(0);
  const ranking = rows
    .map(({ code, cell }, i) => {
      const selected = code === s.category;
      const percentage = escapeText(share(ratio(cell, TOTAL)));
      const end = position(cell.t ?? 0);
      const label = categories[code];
      const split = label.lastIndexOf(" ", 29);
      const lines =
        label.length > 29
          ? [label.slice(0, split), label.slice(split + 1)]
          : [label];
      return `<g transform="translate(0 ${345 + i * 66})">
      ${selected ? `<rect x="42" y="-32" width="1116" height="64" fill="${gold}"/>` : ""}
      <g font-size="23" font-weight="${selected ? "bold" : "normal"}">${lines.map((line, j) => `<text x="60" y="${lines.length === 1 ? 8 : j * 25 - 5}">${escapeText(line)}</text>`).join("")}</g>
      <g transform="translate(472 0)">
        <path d="M${zero} -32v64" stroke="${ink}" opacity=".5"/>
        <rect x="${Math.min(zero, end)}" y="-11" width="${Math.abs(end - zero)}" height="22" fill="${end < zero ? clay : teal}"/>
      </g>
      <g text-anchor="end" font-size="24">
        <text x="1008" y="${cell.flags ? -2 : 8}">${value(cell)}</text>
        <text x="1008" y="22" font-size="18">${flags[cell.flags]}</text>
        <text x="1140" y="8" font-weight="bold">${percentage}</text>
      </g>
    </g>`;
    })
    .join("");
  const bottom = 345 + rows.length * 66;
  return {
    height: bottom + 834,
    title: "What do we mine for?",
    dataset: "ENV_AC_RMEFD",
    content: `<text x="60" y="158">Gross ore mined worldwide to meet EU demand, including investment.</text>
    <text x="60" y="221" font-size="32" font-weight="bold" fill="${teal}">${escapeText(metals[s.metal])}</text>
    <text x="1140" y="221" text-anchor="end">EU total · ${value(TOTAL)}${TOTAL.t === null ? "" : " t"}${suffix(TOTAL)}</text>
    ${s.metal === "gold" ? `<text x="60" y="253" font-size="19">${furnitureNote}</text>` : ""}
    <g font-size="22" font-weight="bold">
      <text x="60" y="286">${title}${rows.length > 8 ? " and selected use" : ""}</text>
      <text x="1008" y="286" text-anchor="end">Tonnes</text>
      <text x="1140" y="286" text-anchor="end">Share</text>
    </g>
    <path d="M60 305H1140M60 ${bottom - 14}H1140" stroke="${ink}"/>
    ${ranking}
    <g transform="translate(0 ${bottom + 676})">${history(data, s)}</g>`,
  };
}

function byCountry(data: Data, s: State) {
  const maximum = countryScale(data);
  const { DE, RMC } = country(data, s);
  const comparison = footprintRatio(RMC, DE);
  const name = countries[s.country];
  const place = s.country === "NL" ? "the Netherlands" : name;
  const bar = (y: number, cell: Cell, colour: string) =>
    cell.t === null
      ? ""
      : `<rect x="267" y="${y}" width="390" height="13" fill="${ink}" opacity=".07"/>
        <rect x="267" y="${y}" width="${(390 * cell.t) / maximum}" height="13" fill="${colour}"/>`;
  const observations = countryRows(data, s);
  let group = "";
  let offset = 0;
  const rows = observations
    .map(({ code, DE, RMC, gap }, i) => {
      const current = countryGroup(gap);
      const heading =
        current === group
          ? ""
          : `<text x="60" y="-46" font-size="22" font-weight="bold">${current}</text>`;
      if (heading) offset += 45;
      group = current;
      const selected = code === s.country;
      return `<g transform="translate(0 ${451 + i * 60 + offset})">
      ${heading}
      ${selected ? `<rect x="42" y="-30" width="1116" height="58" fill="${gold}"/>` : ""}
      <text x="60" y="7" font-size="23" font-weight="${selected ? "bold" : "normal"}">${countries[code]}</text>
      ${bar(-16, DE, teal)}${bar(2, RMC, clay)}
      <g text-anchor="end" font-size="23">
        <text x="888" y="-2">${value(DE)}</text>
        <text x="1140" y="-2">${value(RMC)}</text>
        <g font-size="19"><text x="888" y="21">${flags[DE.flags]}</text><text x="1140" y="21">${flags[RMC.flags]}</text></g>
      </g>
    </g>`;
    })
    .join("");
  const bottom = 451 + observations.length * 60 + offset;
  return {
    height: bottom + 48,
    title: name + " · All metal ores",
    dataset: "ENV_AC_RME",
    content: `<text x="60" y="157">EU countries · Domestic extraction includes exports. Demand includes ore mined abroad.</text>
      <g font-size="24" font-weight="bold">
        <text x="60" y="212" fill="${teal}">Mined in ${place}</text>
        <text x="635" y="212" fill="${clay}">Mined for ${place}</text>
      </g>
      <g font-size="37" font-weight="bold">
        <text x="60" y="258">${value(DE)}</text>
        <text x="635" y="258">${value(RMC)}</text>
      </g>
      <g font-size="21">
        <text x="60" y="287">Gross tonnes${suffix(DE)}</text>
        <text x="635" y="287">Gross tonnes${suffix(RMC)}</text>
      </g>
      <text x="60" y="335" font-weight="bold">${comparison ? `The ore footprint was ${comparison} domestic extraction.` : "A ratio requires both figures and positive domestic extraction."}</text>
      <g font-size="21" font-weight="bold">
        <text x="267" y="377" fill="${teal}">Top · Domestic extraction</text>
        <text x="267" y="405" fill="${clay}">Bottom · Mined for domestic demand</text>
        <text x="888" y="405" text-anchor="end" fill="${teal}">Domestic (t)</text>
        <text x="1140" y="405" text-anchor="end" fill="${clay}">Demand (t)</text>
      </g>
      <path d="M60 418H1140" stroke="${ink}"/>
      ${rows}
      <text x="60" y="${bottom + 12}" font-size="22">All bars use a scale of 0–${maximum / 1_000_000} million tonnes.</text>`,
  };
}

export function materialsImage(data: Data, s: State, digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error("Invalid materials digest");
  const productView = s.view === "products";
  const { height, title, dataset, content } = productView
    ? products(data, s)
    : byCountry(data, s);
  const h = height + 223;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${h}" viewBox="0 0 1200 ${h}" font-family="Arial,sans-serif" font-size="26" fill="${ink}" lang="en">
    <title>What We Unearth · ${title} · ${s.year}</title>
    <rect width="1200" height="${h}" fill="${paper}"/>
    <text x="60" y="50" font-size="22" letter-spacing="3" font-weight="bold">WHAT WE UNEARTH</text>
    <text x="1140" y="50" font-weight="bold" text-anchor="end">${s.year}</text>
    <text x="60" y="111" font-family="Georgia,serif" font-size="55" font-weight="bold">${title}</text>
    ${content}
    <g transform="translate(0 ${height})" font-size="21">
      <rect width="1200" height="223" fill="${ink}"/>
      <g fill="${paper}">
        <text x="60" y="38">${productView ? "These estimates measure gross ore before refining and exclude waste rock." : "The comparison does not measure imports, dependence or self-sufficiency."}</text>
        <text x="60" y="76">Eurostat · doi:10.2908/${dataset} · Accessed ${data.retrieved} · Author’s calculations</text>
        <text x="60" y="114">Years ${firstYear}–${data.latestCommonYear} · Latest common year ${data.latestCommonYear} · SHA-256 ${digest.slice(0, 12)}</text>
        <text x="60" y="152">Eurostat is not responsible for these calculations or their interpretation.</text>
        <text x="60" y="190" font-weight="bold">eberkut.github.io/dataviz/what-we-unearth/</text>
      </g>
    </g>
  </svg>`;
}
