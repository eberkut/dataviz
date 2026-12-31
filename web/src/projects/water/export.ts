import { escapeText } from "../../lib/markup";
import { ceiling, season, stream } from "./charts";
import {
  basinName,
  shareComparison,
  format,
  share,
  type Observation,
  type Selection,
} from "./model";
import { months, shortMonths, uses } from "./state";

const azure = "#176798";
const indigo = "#343d91";
const rule = "#b9d2df";
const display = 'font-family="Georgia,serif" font-style="italic"';

function footer(url: string, digest: string) {
  const lines = url.match(/.{1,104}/g)!;
  return {
    height: 154 + lines.length * 22,
    svg: `<path d="M0 0H1100" stroke="${rule}"/>
      <text y="36">Simulation de 2020, année sèche, avec la météo réelle. Les volumes mensuels sont des estimations.</text>
      <text y="71">France Stratégie · La demande en eau · données détaillées, 2025 · SHA-256 ${escapeText(digest.slice(0, 12))}</text>
      <text y="111" font-weight="bold">Retrouver cette sélection</text>
      ${lines.map((line, i) => `<text font-family="monospace" font-size="17" y="${140 + i * 22}">${escapeText(line)}</text>`).join("")}`,
  };
}

const missing = "Usage non renseigné";
const zero = share(null);

function highlight(active: boolean) {
  return active
    ? '<rect x="-10" y="-25" width="1120" height="34" fill="#dbeaf2"/>'
    : "";
}

function volumes(row: Observation) {
  if (row.withdrawn === null) return `<text x="310">${missing}</text>`;
  return `<text x="480" text-anchor="end" fill="${azure}">${format(row.withdrawn)}</text>
          <text x="788" text-anchor="end" fill="${indigo}">${format(row.consumed!)}</text>
          <text x="1100" text-anchor="end">${format(row.withdrawn - row.consumed!)}</text>`;
}

function split({ current, byUse, state, allUses }: Selection) {
  const litres = current.litres;
  const figure =
    litres === null
      ? `<text y="46" font-size="26">${current.withdrawn === null ? missing : "Prélèvement nul ce mois-ci · calcul pour 100 litres impossible"}</text>`
      : `<text y="147" font-size="38" ${display}>100 litres</text>
       <text y="182">prélevés</text>
       <svg x="183" width="600" height="270">${stream(litres)}</svg>
       <text x="814" y="61" fill="${indigo}" font-size="40" ${display}>${format(litres)} L</text>
       <text x="814" y="92">consommés</text>
       <text x="814" y="201" font-size="40" ${display}>${format(100 - Math.round(litres * 100) / 100)} L</text>
       <text x="814" y="232">retour estimé</text>`;
  const start = litres === null ? 110 : 318;
  return {
    height: start + 486,
    svg: `${figure}
      <g transform="translate(0 ${start})">
        <text font-weight="bold">Millions de m³</text>
        <g text-anchor="end" font-weight="bold">
          <text x="480" fill="${azure}">Prélèvements</text>
          <text x="788" fill="${indigo}">Consommation</text>
          <text x="1100">Restitutions estimées</text>
        </g>
        ${Object.entries(byUse)
          .map(
            ([key, row], i) => `<g transform="translate(0 ${44 + i * 39})">
          ${highlight(key === state.use)}<text>${uses[key]}</text>${volumes(row)}
        </g>`,
          )
          .join("")}
        <path d="M0 303H1100" stroke="${rule}"/>
        <g transform="translate(0 339)" font-weight="bold">
          ${highlight(!state.use)}<text>${uses[""]}</text>${volumes(allUses)}
        </g>
        <text y="405">L’eau consommée est la part du prélèvement qui ne revient pas directement au milieu naturel.</text>
        <text y="440">Le retour estimé se calcule par différence. On ignore où et quand l’eau revient.</text>
      </g>`,
  };
}

function almanac({ profile, state }: Selection) {
  const max = ceiling([profile]);
  const plot = profile.annual && profile.annual.withdrawn > 0;
  const start = plot ? 472 : 45;
  return {
    height: profile.annual ? start + 546 : 0,
    svg: !profile.annual
      ? ""
      : `
      ${
        plot
          ? `<svg x="100" y="0" width="960" height="384">${season(profile, state.month, max)}</svg>
      <g text-anchor="end"><text x="88" y="23">${max} %</text><text x="88" y="374">0 %</text></g>
      <g text-anchor="middle">${shortMonths.map((month, i) => `<text x="${140 + i * 80}" y="402">${month}</text>`).join("")}</g>`
          : ""
      }
      <g transform="translate(0 ${start})" text-anchor="end">
        <g font-weight="bold">
          <text text-anchor="start">Mois</text>
          <text x="270">Prélevé (Mm³)</text><text x="570">Part des prélèvements</text>
          <text x="780">Consommé (Mm³)</text><text x="1100">Part de la consommation</text>
        </g>
        ${profile.months
          .map(
            (row, i) => `<g transform="translate(0 ${44 + i * 39})">
          ${highlight(i + 1 === state.month)}
          <text text-anchor="start">${months[i]}</text>
          <g fill="${azure}"><text x="270">${format(row.withdrawn!)}</text><text x="570">${share(row.withdrawalShare)}</text></g>
          <g fill="${indigo}"><text x="780">${format(row.consumed!)}</text><text x="1100">${share(row.consumptionShare)}${row.comparison === "uncertain" ? " *" : ""}</text></g>
        </g>`,
          )
          .join("")}
      </g>`,
  };
}

const part = (value: number | null) => (value === null ? "—" : share(value));

function basins({ profiles, state }: Selection) {
  const max = ceiling(profiles);
  return {
    height: 1860,
    svg: `<text y="23">De janvier à décembre · échelle commune de 0 à ${max} % · —  ${zero}</text>
      <text y="57">Parts de ${months[state.month - 1]} · prélèvements à gauche, consommation à droite</text>
      ${profiles
        .map((profile, i) => {
          const row = profile.months[state.month - 1];

          return `<g transform="translate(${(i % 4) * 280} ${106 + Math.floor(i / 4) * 176})">
          ${profile.basin === state.basin ? '<rect x="-7" y="-25" width="274" height="167" fill="#dbeaf2" stroke="#176798"/>' : ""}
          <text font-size="16" font-weight="bold">${escapeText(basinName(profile.basin))}</text>
          ${
            profile.annual
              ? `${profile.annual.withdrawn > 0 ? `<svg y="8" width="260" height="104">${season(profile, state.month, max)}</svg>` : `<text font-size="16" y="68">${zero}</text>`}
          <text x="24" y="133" fill="${azure}">${part(row.withdrawalShare)}</text>
          <text x="236" y="133" text-anchor="end" fill="${indigo}">${part(row.consumptionShare)}${row.comparison === "uncertain" ? " *" : ""}</text>`
              : `<text y="68" font-size="17">${missing}</text>`
          }
        </g>`;
        })
        .join("")}`,
  };
}

function comparison(s: Selection) {
  const { current, profile, counts, state } = s;
  const count = counts[state.month - 1];
  const content = state.view === "almanach" ? almanac(s) : basins(s);
  const tally =
    count.eligible === count.uncertain
      ? `Sens de l’écart indéterminé dans les ${count.eligible} bassins comparables.`
      : `${count.eligible} bassins comparables · part plus élevée pour la consommation (${count.higher}) · indéterminé (${count.uncertain})`;
  return {
    height: 246 + content.height,
    svg: `<text y="29">Chaque part rapporte le volume du mois à son propre total annuel. Volumes en millions de m³ (Mm³).</text>
      <path d="M0 68H65" stroke="${azure}" stroke-width="4" stroke-dasharray="8 5"/>
      <path d="M0 105H65" stroke="${indigo}" stroke-width="4"/>
      <text x="84" y="75" fill="${azure}">Prélèvements</text>
      <text x="84" y="112" fill="${indigo}">Consommation</text>
      ${
        profile.annual
          ? `<text x="320" y="75">${format(current.withdrawn!)} sur ${format(profile.annual.withdrawn)} Mm³ · ${share(current.withdrawalShare)}</text>
        <text x="320" y="112">${format(current.consumed!)} sur ${format(profile.annual.consumed)} Mm³ · ${share(current.consumptionShare)}</text>`
          : `<text x="320" y="93">${missing}</text>`
      }
      <text x="320" y="139" font-size="17">${shareComparison(current)}</text>
      <text y="166" font-weight="bold">${tally}</text>
      <text y="202">Part plus élevée pour les prélèvements (${count.lower}) · égalité publiée (${count.equal}) · total annuel nul (${count.zero}) · usage non renseigné (${count.missing})</text>
      <text y="230" font-size="17">* Sens de l’écart incertain : l’arrondi des volumes mensuels peut suffire à expliquer la différence entre les parts.</text>
      <g transform="translate(0 246)">${content.svg}</g>`,
  };
}

const titles = {
  partage: "Consommation et retour au milieu naturel",
  almanach: "La part de chaque mois dans les volumes annuels",
  bassins: "Les saisons de l’eau dans les 40 bassins",
};

export function chart(s: Selection, url: string, digest: string) {
  const { state } = s;
  const selection = `${escapeText(basinName(state.basin))} · ${uses[state.use]} · ${months[state.month - 1]} 2020`;
  const content = state.view === "partage" ? split(s) : comparison(s);
  const end = footer(url, digest);
  const height = 210 + content.height + end.height;
  return `<svg xmlns="http://www.w3.org/2000/svg" xml:lang="fr" width="1200" height="${height}" viewBox="0 0 1200 ${height}">
    <title>À contre-courant · ${selection}</title>
    <desc>${escapeText(url)}</desc>
    <rect width="1200" height="${height}" fill="#f1f6f8"/>
    <g transform="translate(50 0)" font-family="Arial,sans-serif" font-size="20" fill="#102e48">
      <text y="70" font-size="62" ${display}>À contre-courant</text>
      <text x="1100" y="64" text-anchor="end" letter-spacing="3">FRANCE  /  2020</text>
      <text y="121" font-size="32" font-family="Georgia,serif">${titles[state.view]}</text>
      <text y="171" font-size="26" fill="${azure}" font-weight="bold">${selection}</text>
      <path d="M0 195H1100" stroke="${rule}"/>
      <g transform="translate(0 210)">${content.svg}</g>
      <g transform="translate(0 ${210 + content.height})">${end.svg}</g>
    </g>
  </svg>`;
}
