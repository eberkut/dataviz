import { city } from "./city";
import { flags, footprintRatio } from "./format";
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
  firstYear,
  fullScale,
  gapScale,
  metals,
  product,
  ratio,
  years,
} from "./model";

const ink = "#172f32";
const teal = "#00685e";
const clay = "#b34520";
const paper = "#faf6ea";
const million = 1_000_000;
const number = (v: number) => v.toLocaleString("en-GB");
const value = (c: Cell) => (c.t === null ? "Unavailable" : number(c.t));
const suffix = (c: Cell) => (c.flags ? " · " + flags[c.flags] : "");

function bar(
  x: number,
  y: number,
  width: number,
  t: number | null,
  max: number,
  colour: string,
) {
  return t === null
    ? ""
    : `<rect x="${x}" y="${y}" width="${width}" height="15" fill="${ink}" opacity=".07"/>
      <rect x="${x}" y="${y}" width="${(width * t) / max}" height="15" fill="${colour}"/>`;
}

function breakdown({ CPA_F, groups, other, TOTAL }: Product) {
  const construction = ratio(CPA_F, TOTAL);
  const uses = ratio(other, TOTAL);
  const manufacturing = ratio(groups, TOTAL);
  const title = `<text x="60" y="0" font-weight="bold" font-size="32">Total EU footprint in tonnes</text>
    <text x="1140" y="0" text-anchor="end">${value(TOTAL)}${suffix(TOTAL)}</text>`;
  if (construction === null || uses === null || manufacturing === null)
    return title + '<text x="60" y="48">Shares unavailable</text>';
  const share = (v: number) => (v * 100).toFixed(1) + "%";
  return (
    title +
    `
    <rect x="60" y="22" width="1080" height="32" fill="#746544"/>
    <rect x="60" y="22" width="${1080 * construction}" height="32" fill="${teal}"/>
    <rect x="${60 + 1080 * construction}" y="22" width="${1080 * manufacturing}" height="32" fill="${clay}"/>
    <path d="M${60 + 1080 * construction} 22v32m${1080 * manufacturing} -32v32" stroke="${paper}" stroke-width="2"/>
    <g font-size="24" font-weight="bold">
      <text x="60" y="90" fill="${teal}">Construction · ${share(construction)}</text>
      <text x="480" y="90" text-anchor="middle" fill="${clay}">Three groups · ${share(manufacturing)}</text>
      <text x="1140" y="90" text-anchor="end" fill="#655539">Other final uses · ${share(uses)}</text>
    </g>
    <text x="1140" y="121" text-anchor="end" font-size="22">${value(other)}${suffix(other)}</text>`
  );
}

function history(data: Data, s: State) {
  const maximum = gapScale(data, s.metal);
  const calendar = years(data);
  const step = 900 / calendar.length;
  const bars = calendar
    .map((year, i) => {
      const { gap } = product(data, { metal: s.metal, year });
      const selected = year === s.year;
      const h = (70 * (gap.t ?? 0)) / maximum;
      const colour = h > 0 ? teal : clay;
      // Label tiny gaps without imposing a minimum bar height.
      const pointer =
        gap.t && Math.abs(h) < 3
          ? `<path d="M0 ${-h}v${-17 * Math.sign(h)}" stroke="${colour}" stroke-width="2"/>
          <text y="${h > 0 ? -26 : 36}" fill="${colour}" font-size="${Math.min(17, step / 3.6)}">${number(Math.abs(gap.t))} t</text>`
          : "";
      const mark =
        gap.t === null
          ? '<text y="-10">?</text>'
          : h === 0
            ? '<circle r="4"/>'
            : `<rect x="${-step / 3}" y="${Math.min(-h, 0)}" width="${(2 * step) / 3}" height="${Math.abs(h)}" fill="${colour}"/>`;
      return `<g transform="translate(${240 + step * (i + 0.5)} 0)">
      <title>${year} · ${value(gap)}${suffix(gap)}</title>
      ${selected ? `<rect x="${-step / 2}" y="-76" width="${step}" height="152" fill="#efdbab"/>` : ""}
      ${mark}${pointer}
      <text y="102" font-weight="${selected ? "bold" : "normal"}">${year}</text>
    </g>`;
    })
    .join("");
  return `<text x="60" y="-106" font-size="30" font-weight="bold">Construction minus the three groups</text>
    <text x="1140" y="-106" text-anchor="end" font-size="22">Scale −${maximum / million} to +${maximum / million} million tonnes</text>
    <g font-size="22">
      <text x="60" y="-42" fill="${teal}">Construction</text><text x="60" y="-14" fill="${teal}">higher</text>
      <text x="60" y="32" fill="${clay}">Three groups</text><text x="60" y="60" fill="${clay}">higher</text>
    </g>
    <g text-anchor="middle" font-size="${Math.min(20, step / 2.5)}">${bars}</g>
    <path d="M240 0H1140" stroke="${ink}"/>`;
}

function products(data: Data, s: State) {
  const row = product(data, s);
  const { CPA_F, groups, gap } = row;
  const ore =
    s.metal === "aluminium"
      ? "Bauxite and other aluminium ores"
      : metals[s.metal] + " ore";
  const maximum = fullScale(data);
  const detail = detailScale(data, s.metal);
  const ref = product(data, { year: s.year, metal: "copper" });
  const copper =
    s.metal === "iron" && ref.CPA_F.t !== null && ref.groups.t !== null;
  const lines = copper
    ? [ref.CPA_F, ref.groups]
        .map(
          ({ t }, i) =>
            `<path d="M${60 + 500 * i} ${200 + (240 * t!) / maximum}h380" stroke="${ink}" stroke-width="4" stroke-dasharray="14 8"/>`,
        )
        .join("")
    : "";
  const offset = s.zoom ? 114 : 0;
  const closeUp = s.zoom
    ? `<g transform="translate(0 812)" font-size="24">
    <text x="60">Construction</text>
    <text x="60" y="34">Three groups</text>
    <text x="1140" text-anchor="end">Close-up</text>
    <text x="1140" y="34" text-anchor="end">0–${detail / million} million t</text>
    ${bar(250, -15, 660, CPA_F.t, detail, teal)}
    ${bar(250, 19, 660, groups.t, detail, clay)}
  </g>`
    : "";
  const difference =
    gap.t === null
      ? "Comparison unavailable"
      : gap.t === 0
        ? "The estimates are equal"
        : `${gap.t > 0 ? "The construction estimate" : "The estimate for the three groups"} is ${number(Math.abs(gap.t))} tonnes higher`;
  const skyline = city(CPA_F.t, groups.t, maximum, s.metal);
  return {
    height: 1420 + offset,
    title: ore,
    dataset: "ENV_AC_RMEFD",
    content: `<text x="60" y="153">Tonnes of gross ore mined worldwide for EU final demand, including capital formation.</text>
    <g text-anchor="middle" font-weight="bold" font-size="27">
      <g fill="${teal}"><text x="350" y="202">Construction${suffix(CPA_F)}</text>
        <text x="350" y="258" font-size="46">${value(CPA_F)}</text></g>
      <g fill="${clay}"><text x="850" y="202">Three manufacturing groups${suffix(groups)}</text>
        <text x="850" y="258" font-size="46">${value(groups)}</text></g>
    </g>
    <svg x="100" y="275" width="1000" height="440">${skyline}${lines}</svg>
    <text x="60" y="755" font-size="23">Depth runs from 0 to ${maximum / million} million tonnes, in steps of 10 million. The city is symbolic.</text>
    ${closeUp}
    <g transform="translate(0 ${817 + offset})">
      <text x="60" font-weight="bold" font-size="30">${difference}${suffix(gap)}</text>
      ${s.metal === "nickel" ? '<text x="60" y="37">Eurostat gives no uncertainty range to judge whether the difference is meaningful.</text>' : ""}
      ${copper ? `<text x="60" y="37" font-size="23">Dashed lines · Copper ore in ${s.year} · Left ${value(ref.CPA_F)} t${suffix(ref.CPA_F)} · Right ${value(ref.groups)} t${suffix(ref.groups)}</text>` : ""}
      <g font-size="23">
        <text x="60" y="79">The three groups cover computers, electronics and optical products, electrical equipment,</text>
        <text x="60" y="108">and motor vehicles, trailers and semi-trailers.</text>
      </g>
      <g transform="translate(0 170)">${breakdown(row)}</g>
      <g transform="translate(0 470)">${history(data, s)}</g>
    </g>`,
  };
}

function byCountry(data: Data, s: State) {
  const maximum = countryScale(data);
  const { DE, RMC } = country(data, s);
  const comparison = footprintRatio(RMC, DE);
  const name = countries[s.country];
  const rows = (Object.keys(countries) as Country[])
    .map((code, i) => {
      const { DE, RMC } = country(data, { country: code, year: s.year });
      const selected = code === s.country;
      return `<g transform="translate(0 ${354 + i * 71})">
      ${selected ? '<rect x="40" y="-37" width="1120" height="69" fill="#efdbab"/>' : ""}
      <text x="60" y="5" font-weight="${selected ? "bold" : "normal"}">${countries[code]}</text>
      ${bar(245, -23, 440, DE.t, maximum, teal)}
      ${bar(245, -2, 440, RMC.t, maximum, clay)}
      <g text-anchor="end">
        <text x="895" y="-7">${value(DE)}</text>
        <text x="1140" y="-7">${value(RMC)}</text>
        <g font-size="20"><text x="895" y="22">${flags[DE.flags]}</text><text x="1140" y="22">${flags[RMC.flags]}</text></g>
      </g>
    </g>`;
    })
    .join("");
  return {
    height: 1140,
    title: name + " · All metal ores",
    dataset: "ENV_AC_RME",
    content: `<text x="60" y="154">Domestic extraction counts gross tonnes mined within each country.</text>
      <text x="60" y="191">The footprint counts gross tonnes mined worldwide to meet that country’s final demand.</text>
      <g font-size="24">
        <text x="245" y="258" fill="${teal}" font-weight="bold">Top · Domestic extraction</text>
        <text x="245" y="293" fill="${clay}" font-weight="bold">Bottom · Footprint</text>
        <text x="895" y="293" text-anchor="end" fill="${teal}" font-weight="bold">Domestic (t)</text>
        <text x="1140" y="293" text-anchor="end" fill="${clay}" font-weight="bold">Footprint (t)</text>
      </g>
      <path d="M60 311H1140" stroke="${ink}"/>
      ${rows}
      <text x="60" y="1054" font-size="22">All bars use a scale of 0–${maximum / million} million tonnes.</text>
      ${!comparison ? "" : `<text x="60" y="1104" font-weight="bold">${name}’s footprint is ${comparison} its domestic extraction.</text>`}`,
  };
}

export function materialsImage(data: Data, s: State, digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error("Invalid materials digest");
  const productView = s.view === "products";
  const { height, title, dataset, content } = productView
    ? products(data, s)
    : byCountry(data, s);
  const h = height + 185;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${h}" viewBox="0 0 1200 ${h}" font-family="Arial,sans-serif" font-size="26" fill="${ink}" lang="en">
    <title>What We Unearth · ${title} · ${s.year}</title>
    <rect width="1200" height="${h}" fill="${paper}"/>
    <text x="60" y="50" font-size="22" letter-spacing="3" font-weight="bold">WHAT WE UNEARTH</text>
    <text x="1140" y="50" font-weight="bold" text-anchor="end">${s.year}</text>
    <text x="60" y="111" font-family="Georgia,serif" font-size="55" font-weight="bold">${title}</text>
    ${content}
    <g transform="translate(0 ${height})" font-size="21">
      <rect width="1200" height="185" fill="${ink}"/>
      <g fill="${paper}">
        <text x="60" y="38">${productView ? "These estimates measure gross ore before refining and exclude waste rock." : "The comparison does not measure imports, dependence or self-sufficiency."}</text>
        <text x="60" y="76">Eurostat · doi:10.2908/${dataset} · Accessed ${data.retrieved} · Author’s calculations</text>
        <text x="60" y="114">Years ${firstYear}–${data.latestCommonYear} · Latest common year ${data.latestCommonYear} · SHA-256 ${digest.slice(0, 12)}</text>
        <text x="60" y="152" font-weight="bold">eberkut.github.io/dataviz/what-we-unearth/</text>
      </g>
    </g>
  </svg>`;
}
