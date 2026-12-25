import { flags, footprintRatio } from "./format";
import {
  type Cell,
  type Country,
  type Data,
  type State,
  countries,
  country,
  countryScale,
  years,
} from "./model";

// Both engravings fit a radius of 100. Scale area by tonnes on one fixed
// scale for the entire edition, including the very smallest observations.
const core = `<circle r="100" fill="#00574e"/>
  <path fill="#008072" d="M-112-104H115V-37C24-94 27 3-49-32L-112-47Z"/>
  <path fill="#093c3b" d="M-100-8C-27 4-24 47 29 20S90-5 107 7V105H-100Z"/>
  <path fill="#007064" d="M-100 31C-22 27-23 84 47 44S121 42 122 42V112H-100Z"/>
  <g fill="none" stroke="#a9dac2" stroke-width="1.1">
    ${Array.from(
      { length: 22 },
      (_, i) =>
        `<path transform="translate(0 ${i * 10 - 105})" d="M-112-8 C-54-12 -27 ${i * 2.4} 3 ${i * 1.8 - 3} S70 -35 114-4"/>`,
    ).join("")}
  </g>
  <path d="M-45-100L-8-12-17-1 48 94M-7-12 9-30 30-120M10 40-45 100" fill="none" stroke="#e9c779" stroke-width="3"/> `;

const globe = `<circle r="100" fill="#963619"/>
  <path fill="#d56636" d="M-96-70L-16-113 38-105 31-83 13-65 30-68 41-89 84-74 101-26 80-21 72-31 50-16 46-5 26-23 21-20 28-11 13-1 2-23-18-29-24-36-26-29-35-32-37-27-50-27-49-37-40-39-45-44-31-51-21-46-22-57-30-55-39-62-23-77-50-75-58-82-70-65-89-56Z M-51-23L-41-26-24-25-20-20-7-20 7 3 19 2 16 11 4 22 5 41-2 46-13 63-24 65-32 48-30 36-36 25-35 15-41 11-56 13-68 1-65-10Z M9 42L19 32 15 48 10 51Z M-57-53L-51-65-47-59-43-53Z M-66-56L-60-60-60-54Z M-75 50L-95 32-107 43-96 82Z"/>
  <g fill="none" stroke="#fbe8b6" stroke-width="1" opacity=".8">
    <path d="M0-100V100"/>
    ${[20, 40, 60, 78, 91, 98].map((r) => `<ellipse rx="${r}" ry="100"/>`).join("")}
    ${Array.from({ length: 13 }, (_, i) => {
      const y = 100 * Math.sin(((i - 6) * Math.PI) / 14);
      return `<path d="M-100 ${y}Q0 ${y + 24} 100 ${y}"/>`;
    }).join("")}
  </g>`;

export function orePair(data: Data, s: State) {
  const { DE, RMC } = country(data, s);
  const maximum = countryScale(data);
  const disk = (x: number, cell: Cell, drawing: string) => {
    if (!cell.t)
      return `<text x="${x}" y="138" text-anchor="middle" fill="#172f32" font-size="26">${cell.t === 0 ? "0 t" : "No data"}</text>`;
    const radius = 145 * Math.sqrt(cell.t / maximum);
    return `<g transform="translate(${x} 150) scale(${radius / 100})" clip-path="url(#ore-disc)">${drawing}</g>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 640 300">
    <defs><clipPath id="ore-disc"><circle r="100"/></clipPath></defs>
    <path d="M5 150H635M160 4V296M480 4V296" stroke="#92876e" stroke-dasharray="3 5" fill="none"/>
    ${disk(160, DE, core)}${disk(480, RMC, globe)}
  </svg>`;
}

function marker(t: number | null, maximum: number, name: string) {
  return t === null
    ? ""
    : `<i class="${name}" style="left:${(100 * t) / maximum}%"></i>`;
}

export function countryRows(data: Data, s: State) {
  return (Object.keys(countries) as Country[])
    .map((code) => {
      const { DE, RMC } = country(data, { country: code, year: s.year });
      const gap = DE.t === null || RMC.t === null ? -Infinity : RMC.t - DE.t;
      return { code, DE, RMC, gap };
    })
    .sort((a, b) => (a.gap === b.gap ? 0 : b.gap - a.gap));
}

export function countryGroup(gap: number) {
  return !Number.isFinite(gap)
    ? "Incomplete figures"
    : gap > 0
      ? "Demand exceeds domestic extraction"
      : gap < 0
        ? "Domestic extraction exceeds demand"
        : "Equal amounts";
}

const numbers = new Intl.NumberFormat("en-GB");
function exact({ t, flags: code }: Cell, unit = "") {
  const value = t === null ? "Unavailable" : numbers.format(t) + unit;
  return code ? value + " (" + flags[code] + ")" : value;
}

function difference(gap: number) {
  if (!Number.isFinite(gap)) return "—";
  if (gap === 0) return "0";
  const magnitude = Math.abs(gap) / 1e6;
  // Keep the sign and first significant digit even for near ties.
  const digits = magnitude < 0.1 ? Math.ceil(-Math.log10(magnitude)) : 1;
  return (gap > 0 ? "+" : "−") + magnitude.toFixed(digits);
}

function nationalPlot(data: Data, s: State) {
  const maximum = countryScale(data);
  const rows = countryRows(data, s);
  const larger = rows.filter(({ gap }) => gap > 0);
  const zeroes = larger.filter(({ DE }) => DE.t === 0).length;
  const complete = rows.filter(({ gap }) => Number.isFinite(gap)).length;
  const comparison = complete
    ? `Demand exceeded domestic extraction in <b>${larger.length} of ${complete}</b> countries.${zeroes ? ` Of these, ${zeroes} recorded no extraction.` : ""}`
    : "No country has both figures for this year.";
  let previous = "";
  return `<h2>EU countries in ${s.year}</h2>
  <p class="group-note">${comparison} Gap = demand − extraction. Select a country to see both figures.</p>
  <div class="ore-guides">
    <div class="ore-key"><span>Mined domestically</span><span>Mined for domestic demand</span></div>
    <div class="ore-axis"><span>Million tonnes</span><div>${[0, 1, 2, 3, 4].map((i) => `<span>${(maximum / 4e6) * i}</span>`).join("")}</div><span>Gap</span></div>
  </div>
  ${rows
    .map(({ code, DE, RMC, gap }) => {
      const group = countryGroup(gap);
      const heading = previous === group ? "" : `<h3>${group}</h3>`;
      previous = group;
      const span = (100 * Math.abs(gap)) / maximum;
      const line = Number.isFinite(span)
        ? `<span class="ore-distance" style="left:${(100 * Math.min(DE.t!, RMC.t!)) / maximum}%;width:${span}%;color:${gap < 0 ? "var(--left)" : "var(--red)"}"></span>`
        : "";
      const display = difference(gap);
      const gapLabel = Number.isFinite(gap)
        ? `${display} million tonnes (gap ${numbers.format(gap)} tonnes)`
        : "— gap unavailable";
      return `${heading}<button data-country="${code}" aria-pressed="${code === s.country}" aria-label="${countries[code]} ${gapLabel}. In tonnes, mined domestically ${exact(DE)}, mined for domestic demand ${exact(RMC)}">${countries[code]}<span class="ore-line" aria-hidden="true"${line ? ` style="--span:${span}"` : ""}>${line}${marker(DE.t, maximum, "mined")}${marker(RMC.t, maximum, "footprint")}</span><span class="ore-gap" aria-hidden="true">${display}</span></button>`;
    })
    .join("")}`;
}

export function countryFocus(data: Data, s: State) {
  const { DE, RMC } = country(data, s);
  const multiple = footprintRatio(RMC, DE);
  const name = countries[s.country];
  const place = s.country === "NL" ? "the Netherlands" : name;
  const text = multiple
    ? `<p class="ore-ratio" data-larger="${DE.t! > RMC.t! ? "domestic" : "footprint"}">The ore footprint was <strong>${multiple}</strong> domestic extraction.</p>`
    : "";
  return `<h2>${name} · ${s.year}</h2>
  ${orePair(data, s)}
  <dl><div><dt>Mined in ${place}</dt><dd>${exact(DE, " tonnes")}</dd></div><div><dt>Mined for ${place}</dt><dd>${exact(RMC, " tonnes")}</dd></div></dl>${text}
  <p class="group-note">Circle area shows tonnes of gross ore. These figures cannot tell us how much a country imported or how self-sufficient it was.</p>`;
}

export function countryTable(data: Data, s: State) {
  const period = years(data);
  const persistent = (Object.keys(countries) as Country[])
    .filter((code) =>
      period.every((year) => {
        const { DE, RMC } = data.countries[year][code];
        return DE.t !== null && RMC.t !== null && DE.t > RMC.t;
      }),
    )
    .map((code) => countries[code]);
  const names = new Intl.ListFormat("en-GB").format(persistent);
  return `<div>${nationalPlot(data, s)}</div>
  ${names ? `<p class="group-note">In ${names}, domestic extraction exceeded demand every year from ${period[0]} to ${data.latestCommonYear}.</p>` : ""}
  <details id="country-numbers"><summary>Exact figures for all EU countries</summary>
  <table><caption>All metal ores · ${s.year} · tonnes</caption><thead><tr><th>Country</th><th>Mined domestically</th><th>Mined for domestic demand</th></tr></thead><tbody>${(
    Object.keys(countries) as Country[]
  )
    .map((code) => {
      const { DE, RMC } = country(data, { ...s, country: code });
      return `<tr class="${s.country === code ? "selected" : ""}"><th scope="row">${countries[code]}</th><td>${exact(DE)}</td><td>${exact(RMC)}</td></tr>`;
    })
    .join("")}</tbody></table></details>`;
}
