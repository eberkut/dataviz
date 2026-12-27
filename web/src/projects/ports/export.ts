import { escapeText } from "../../lib/markup";
import { ink, sea, rust, quay, tide } from "./charts";
import { countryName, crossover, type Row, type Selection } from "./model";
import { directions, focus, name, sample, share, volume } from "./view";

function pin(row: Row, first: boolean, y: number) {
  const pair = directions(row);
  const [a, i, d, o] = row.counts;
  return `<g transform="translate(0 ${y})">
    <text font-size="24" font-weight="bold">${first ? "▼" : "▲"} ${escapeText(name(row))}</text>
    <text y="34" fill="${sea}">Arriving · ${escapeText(pair.arriving)} · ${volume(i)} of ${volume(a)} TEU</text>
    <text x="566" y="34" fill="${rust}">Departing · ${escapeText(pair.departing)} · ${volume(o)} of ${volume(d)} TEU</text>
    <text y="65">Overall · ${escapeText(share(row.overall))} · ${volume(i + o)} of ${volume(row.total)} TEU empty</text>
    ${row.discrepancy ? `<text y="90" font-size="17">${escapeText(row.discrepancy)}</text>` : ""}
  </g>`;
}

function legend(selection: Selection) {
  const { history, split, weight } = selection.state;
  if (history) {
    const year = crossover(selection);
    return `<text fill="${sea}">● Arriving</text><text x="182" fill="${rust}">■ Departing</text>
    <text x="366">Shading · selected year</text>
    ${year ? `<text x="1100" text-anchor="end" fill="${rust}">◆ Departures pull ahead in ${year}</text>` : ""}`;
  }
  const width =
    weight === "pooled" ? "Width shows total traffic." : "One column per port.";
  return `<text>Dark tick · overall</text>
    ${split ? `<text x="224" fill="${sea}">Solid · higher on arrival</text><text x="509" fill="${rust}">Striped · higher on departure</text>` : ""}
    <text x="1100" text-anchor="end">${width}</text>`;
}

export function chart(selection: Selection, url: string, digest: string) {
  const { state, history, port, peer } = selection;
  const { summary: rates, alternative } = focus(selection);
  if (!rates || !alternative) return;
  const primary = directions(rates);
  const secondary = directions(alternative);
  const period = history[0].year + "–" + history.at(-1)!.year;
  const region = state.country
    ? countryName(state.country)
    : state.scope === "eu"
      ? "EU countries"
      : "All reporting countries";
  const size = state.floor
    ? "At least " + volume(state.floor) + " TEU per port"
    : "All port sizes";
  const pooled = state.weight === "pooled";
  const details = state.history
    ? []
    : [port, peer].filter((row) => row !== null);
  const footer = 856 + details.length * 122;
  const link = url.match(/.{1,105}/g)!;
  const height = footer + 190 + link.length * 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}">
    <title>Running Empty · ${state.year} · ${escapeText(region)}</title>
    <desc>${escapeText(url)}</desc>
    <rect width="1200" height="${height}" fill="#faf7ed"/>
    <rect width="1200" height="151" fill="#d9eae8"/>
    <g fill="${ink}" font-family="Arial,sans-serif" font-size="20" transform="translate(50 0)">
      <text y="74" font-family="Georgia,serif" font-size="62" font-weight="bold">Running <tspan fill="${rust}" font-style="italic">Empty</tspan></text>
      <text y="120" font-family="Georgia,serif" font-size="28">How much container traffic travels empty?</text>
      <text x="1100" y="60" font-family="monospace" text-anchor="end">dataviz / ${state.history ? period : state.year}</text>
      <text x="1100" y="118" text-anchor="end" font-weight="bold" font-size="26">${sample(selection)}</text>
      <text y="190" font-weight="bold">${escapeText(region)} · ${size} · ${state.history ? "Same ports throughout " + period : "Four complete quarters in " + state.year}</text>
      <g transform="translate(0 232)">${legend(selection)}</g>
      <g transform="translate(0 248)">${state.history ? tide(selection, 1100) : quay(selection, 1100)}</g>
      <rect y="606" width="1100" height="95" fill="${ink}"/>
      <g fill="#faf7ed">
        <text x="22" y="644" font-size="23" font-weight="bold">${pooled ? "All traffic" : "Average of ports"} · ${state.year}</text>
        <text x="22" y="678">${volume(rates.total)} TEU handled</text>
        <g text-anchor="middle" font-size="30" font-weight="bold">
          <text x="510" y="646">${escapeText(share(rates.overall))}</text>
          <text x="746" y="646">${escapeText(primary.arriving)}</text>
          <text x="982" y="646">${escapeText(primary.departing)}</text>
        </g>
        <g text-anchor="middle">
          <text x="510" y="678">overall</text><text x="746" y="678">arriving</text><text x="982" y="678">departing</text>
        </g>
      </g>
      <rect y="701" width="1100" height="50" fill="#d9eae8"/>
      <text x="22" y="733">${pooled ? "Average of ports" : "All traffic"} · ${state.year}</text>
      <g text-anchor="middle" font-weight="bold">
        <text x="510" y="733">${escapeText(share(alternative.overall))}</text>
        <text x="746" y="733">${escapeText(secondary.arriving)}</text>
        <text x="982" y="733">${escapeText(secondary.departing)}</text>
      </g>
      <text y="789">Each port counts equally in the average. All traffic pools empty and total TEU for each share.</text>
      <text y="823">Total arrivals · ${volume(rates.counts[0])} TEU</text>
      <text x="566" y="823">Total departures · ${volume(rates.counts[2])} TEU</text>
      ${details.map((row, index) => pin(row, index === 0, 876 + index * 122)).join("")}
      <g transform="translate(0 ${footer})">
        <path d="M0 0H1100" stroke="${ink}"/>
        <text y="36">TEU = twenty-foot equivalent unit. All partners, including domestic traffic. HaminaKotka excluded.</text>
        <text y="72">Eurostat maritime statistics · ${period} · SHA-256 ${escapeText(digest.slice(0, 12))}</text>
        <text y="104">Author’s calculations. Eurostat is not responsible for these results or their interpretation.</text>
        <text y="145" font-weight="bold">Explore this selection</text>
        ${link.map((line, i) => `<text font-family="monospace" font-size="17" y="${174 + i * 24}">${escapeText(line)}</text>`).join("")}
      </g>
    </g>
  </svg>`;
}
