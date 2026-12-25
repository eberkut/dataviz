import {
  clock,
  dayOutcome,
  dayKey,
  arrows,
  edition,
  comparison,
  departureModes,
  departures,
  hour,
  startRanges,
  type Day,
  type State,
  type Study,
} from "./model";
import { siteLabel, type Site } from "./stations";

const navy = "#123954";
const teal = "#007774";
const orange = "#aa4112";
const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const date = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

// Keep names intact in standalone SVGs, including hyphenated communes and site dates.
function stationLines(site: Site, limit: number) {
  let label = siteLabel(site);
  const lines = [];
  while (label.length > limit) {
    const cut =
      Math.max(
        label.lastIndexOf(" ", limit),
        label.lastIndexOf("-", limit - 1) + 1,
      ) || limit;
    lines.push(label.slice(0, cut));
    label = label.slice(cut).trimStart();
  }
  lines.push(label);
  return lines.map(escape);
}

function comparisonPanel(
  a: Site,
  b: Site,
  first: Study,
  second: Study,
  labels: string[],
  selected: string | null,
) {
  const {
    coverage,
    a: left,
    b: right,
    provisional,
    slots,
    both,
    sameTime,
    onlyA,
    onlyB,
    neither,
    example,
  } = comparison(first, second, selected);
  const title = `<text x="60" y="38" font-size="29" font-weight="bold">Dates communes · ${coverage.complete} sur ${coverage.total} · années couvertes · ${coverage.years}</text>`;
  const columns = (values: (string | number)[], y: number) =>
    values
      .map(
        (value, i) =>
          `<text x="${675 + 220 * i}" y="${y}" text-anchor="end">${value}</text>`,
      )
      .join("");
  const heading = coverage.eligible
    ? `<g font-size="21">${columns(departureModes, 75)}${columns(labels, 101)}</g>`
    : `<text x="60" y="80" fill="${orange}">Comparaison impossible · il faut 80 % de dates complètes et au moins 10 années.</text>`;
  let y = 142;
  const rows = (
    [
      [a, first, left],
      [b, second, right],
    ] as const
  ).map(([site, result, counts], i) => {
    const values = coverage.eligible
      ? `<g font-weight="bold">${columns([counts.fixed, counts.flex, counts.any], y)}</g>`
      : "";
    const lines = stationLines(site, 26);
    const names = lines
      .map((line, j) => `<text x="60" y="${y + 30 * j}">${line}</text>`)
      .join("");
    y += 30 * lines.length;
    const own = result.coverage;
    const support = coverage.eligible
      ? ` · Mesures de code 9 · ${provisional[i]} sur ${slots}`
      : ` · Dates complètes · ${own.complete} sur ${own.total}`;
    const detail = `<text x="60" y="${y}" font-size="21">Station ${escape(site.station)}${support}</text>`;
    y += 42;
    return names + values + detail;
  });
  const overlap = coverage.eligible
    ? `<g font-size="23">
    <text x="60" y="${y}" font-weight="bold">Sans contrainte · Balade possible aux deux stations · ${both} j sur ${coverage.complete}</text>
    <text x="60" y="${y + 32}">Même heure de départ possible · ${sameTime} j. Horaires différents nécessaires · ${both - sameTime} j.</text>
    <text x="60" y="${y + 64}">Première station seulement · ${onlyA.length} j. Seconde seulement · ${onlyB.length} j. Aucune des deux · ${neither} j.</text>
    </g>`
    : "";
  if (coverage.eligible) y += 107;
  let detail = "";
  if (coverage.eligible && example) {
    detail += `<text x="60" y="${y}" font-weight="bold">Départs possibles le ${date(example[0].date)} · sans contrainte</text>`;
    y += 33;
    for (const [i, row] of example.entries()) {
      const starts = startRanges(row.starts).map(({ first, last }) =>
        first === last ? hour(first) : hour(first) + "–" + hour(last),
      );
      if (!starts.length) starts.push("aucun départ au sec");
      detail += `<text x="60" y="${y}">${i === 0 ? "Première" : "Seconde"} station</text>`;
      for (let j = 0; j < starts.length; j += 3) {
        detail += `<text x="300" y="${y}">${starts.slice(j, j + 3).join(" ou ")}</text>`;
        y += 32;
      }
    }
  }
  return {
    height: y,
    svg:
      title +
      heading +
      rows.join("") +
      overlap +
      `<g font-size="22">${detail}</g>`,
  };
}

function field(result: Study, state: State, day: Day) {
  const mark = (kind: ReturnType<typeof dayOutcome>) => {
    switch (kind) {
      case "onTime":
        return '<circle r="7" fill="#7295a7"/>';
      case "beyond":
        return `<circle r="7" stroke="${orange}" stroke-width="2" fill="none"/>`;
      case "rain":
        return `<path d="M-9 7l7-14M-3 7l7-14M3 7l7-14" stroke="${navy}" stroke-width="3"/>`;
      case "gap":
        return `<path d="M-7 -7L7 7M-7 7L7 -7" stroke="${navy}" stroke-width="3"/>`;
      default:
        return `<circle r="12" fill="${teal}"/><text y="6" fill="white" text-anchor="middle" font-weight="bold" font-size="19">${arrows[kind]}</text>`;
    }
  };
  const labels = dayKey(result).filter(([, count]) => count);
  const height = 220 + 34 * Math.ceil(labels.length / 3);
  const legend = labels
    .map(
      ([kind, count, label], i) =>
        `<g transform="translate(${72 + 360 * (i % 3)} ${222 + Math.floor(i / 3) * 34})">${mark(kind)}<text x="20" y="6" font-size="21">${count} ${label}</text></g>`,
    )
    .join("");
  const grid = result.rows
    .map((row, i) => {
      const yearIndex = Math.floor(i / state.days);
      const x = 60 + Math.floor(yearIndex / 5) * 273;
      const y = 55 + (yearIndex % 5) * 30;
      const index = i % state.days;
      return `${index === 0 ? `<text x="${x}" y="${y + 7}" font-size="20">${row.date.slice(0, 4)}</text>` : ""}<g transform="translate(${x + 72 + index * 29} ${y})">${row.date === day.date ? '<rect x="-14" y="-14" width="28" height="28" rx="3" fill="#ffe59c"/>' : ""}${mark(dayOutcome(row, result))}</g>`;
    })
    .join("");
  return {
    height,
    svg: `<g transform="translate(0 487)"><text x="60" y="16" font-size="21">Un point par jour, dans l’ordre des dates · En jaune, le ${date(day.date)}${result.counts.flex > result.counts.fixed ? " · Flèches dans la marge" : ""}</text>${grid}${legend}</g>`,
  };
}

export function weatherImage(
  { retrieved, digest }: { retrieved: string; digest: string },
  site: Site,
  state: State,
  result: Study,
  day: Day,
  other?: { site: Site; result: Study },
): string {
  const { coverage, counts, best, curve, strict, provisional } = result;
  if (!coverage.eligible) throw Error("Insufficient weather coverage");
  const heading = stationLines(site, 36);
  const extra = (heading.length - 1) * 44;
  const { duration, departure } = state;
  const labels = departures(state);
  const start = new Date("2008-" + state.date).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const period =
    state.days === 1 ? `Le ${start}` : `7 jours à partir du ${start}`;
  const cutoff =
    coverage.total % state.days
      ? ` · fin des relevés le ${date(result.rows.at(-1)!.date)}`
      : "";
  const total = coverage.complete;
  const rows = [
    [labels[0], counts.fixed, navy],
    [labels[1], counts.flex, teal],
    [labels[2], counts.any, orange],
  ] as const;
  const bars = rows
    .map(
      ([label, count, color], i) => `
    <g transform="translate(60 ${299 + 52 * i})">
      <text y="-25" font-size="19">${departureModes[i]}</text>
      <text>${label}</text>
      <rect x="305" y="-21" width="600" height="22" fill="#dbeaf2"/>
      <rect x="305" y="-21" width="${(600 * count) / total}" height="22" fill="${color}"/>
      <text x="1080" text-anchor="end" font-weight="bold">${count} / ${total}</text>
    </g>`,
    )
    .join("");
  const endHour = 18 - duration / 60;
  const x = (minutes: number) =>
    120 + (960 * (minutes - 540)) / (540 - duration);
  const y = (count: number) => Math.round(750 - (180 * count) / total);
  const points = curve
    .map((count, i) => `${x(540 + 6 * i)},${y(count)}`)
    .join(" ");
  const ticks = Array.from(
    { length: endHour - 8 },
    (_, i) =>
      `<text x="${x(540 + 60 * i)}" y="785" text-anchor="middle">${9 + i} h</text>`,
  ).join("");
  const strip = Array.from(
    day.slots,
    (slot, i) =>
      `<rect x="${60 + 12 * i}" y="960" width="12" height="44" fill="${["url(#absent)", "#fff2ca", "#2370ac", "#fff2ca", "#2370ac"][slot]}"/>`,
  ).join("");
  const hours = Array.from(
    { length: 10 },
    (_, i) => `<g transform="translate(${60 + 120 * i} 0)">
  <path d="M0 1004v9" stroke="${navy}"/><text y="1040" text-anchor="middle">${9 + i} h</text></g>`,
  ).join("");
  const walk = day.flex ?? day.any;
  const frame = (start: number, dashed = false) =>
    `<rect x="${60 + 2 * (start - 540)}" y="954" width="${2 * duration}" height="56" stroke="${navy}" stroke-width="5" fill="none"${dashed ? ' stroke-dasharray="12 7"' : ""}/>`;
  const compareWalks = !day.fixed && walk !== null;
  const dayResult = !day.complete
    ? "Journée incomplète, exclue du calcul"
    : walk === null
      ? "Aucun créneau sec entre 9 h et 18 h"
      : `${day.flex === null ? "Hors marge · en pointillé" : "Créneau sec"} · ${clock(walk)} – ${clock(walk + duration)}`;
  const bestNote = best.count
    ? `Dans la marge · ${hour(best.start)} · ${best.count} j${best.ties > 1 ? " · " + best.ties + " ex æquo" : ""}`
    : "Aucun départ au sec dans la marge";
  const comparisonNote = `${labels[1]} · à heure fixe au mieux ${best.count} j · en adaptant l’heure chaque jour ${counts.flex} j`;
  const benchmark =
    result.peak.count > best.count
      ? `Hors marge · ${hour(result.peak.start)} · ${result.peak.count} j`
      : "";
  const windows = startRanges(day.starts).map(({ first, last }) =>
    first === last ? hour(first) : hour(first) + "–" + hour(last),
  );
  const lines = [];
  for (let i = 0; i < windows.length; i += 3) {
    lines.push(
      `<text x="60" y="${1125 + lines.length * 34}" font-size="23">${i ? "" : "Départs au sec · "}${windows.slice(i, i + 3).join(" ou ")}</text>`,
    );
  }
  const offset = lines.length * 34;
  const panel =
    other &&
    comparisonPanel(
      site,
      other.site,
      result,
      other.result,
      labels,
      state.selected,
    );
  const shift = compareWalks ? 108 : 0;
  const panelTop = 1108 + offset + shift;
  const footer = panelTop + (panel?.height ?? 12);
  const fieldPlot = field(result, state, day);
  const height = extra + footer + 196 + fieldPlot.height;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}" fill="${navy}" font-family="Arial, sans-serif" font-size="25">
  <title>Dehors quand même · ${escape(siteLabel(site))} · ${edition}</title>
  <defs><pattern id="absent" patternUnits="userSpaceOnUse" width="8" height="8"><path d="M0 8L8 0" stroke="${navy}" stroke-width="2"/></pattern></defs>
  <rect width="1200" height="${height}" fill="white"/>
  <rect width="1200" height="${178 + extra}" fill="${navy}"/>
  <g fill="white">
    <text x="60" y="49" fill="#f8c451" font-weight="bold">DEHORS QUAND MÊME · ${edition}</text>
    <text x="1140" y="49" text-anchor="end">Station ${escape(site.station)} · ${site.altitude} m</text>
    ${heading.map((line, i) => `<text x="60" y="${108 + i * 44}" font-size="${heading.length === 1 ? 40 : 36}" font-weight="bold">${line}</text>`).join("")}
    <text x="60" y="${150 + extra}" font-size="22">${period} chaque année · 9 h–18 h locales${cutoff}</text>
  </g>
  <g transform="translate(0 ${extra})">
  <text x="60" y="234" font-size="32" font-weight="bold">Balade de ${duration / 60} h · Jours au sec selon le choix du départ</text>
  ${bars}
  <text x="60" y="440" font-size="22">${total} dates complètes sur ${coverage.total} · ${coverage.years} années · 0 mm pendant toute la balade</text>
  <text x="60" y="468" font-size="22">Dans chaque plage horaire, on choisit le départ après coup, en sachant quand il a plu.</text>
  ${fieldPlot.svg}
  <g transform="translate(0 ${fieldPlot.height})">
  <rect y="482" width="1200" height="395" fill="#eaf5fa"/>
  <text x="60" y="531" font-size="24" font-weight="bold">${bestNote}</text>
  <text x="1140" y="531" text-anchor="end" font-size="22" fill="${orange}">– – Sans contrainte · ${counts.any} j</text>
  <text x="98" y="579" text-anchor="end">${total}</text><text x="98" y="757" text-anchor="end">0</text>
  <path d="M120 570h960M120 750h960" stroke="#90afbf"/>
  <rect x="${x(best.from)}" y="570" width="${x(best.until) - x(best.from)}" height="180" fill="#c7e9e3"/>
  <polyline points="${points}" stroke="${teal}" stroke-width="5" fill="none"/>
  <path d="M120 ${y(counts.any)}h960" stroke="${orange}" stroke-dasharray="11 8" stroke-width="3"/>
  ${best.count && best.start !== departure ? `<path d="M0 -13L13 0 0 13 -13 0Z" transform="translate(${x(best.start)} ${y(best.count)})" fill="white" stroke="${teal}" stroke-width="4"/>` : ""}
  <circle cx="${x(departure)}" cy="${y(counts.fixed)}" r="10" stroke="${navy}" stroke-width="3" fill="#f8c451"/>
  ${ticks}
  <text x="60" y="823" font-size="23">Point jaune · ${hour(departure)}. ${best.count && best.start !== departure ? "Losange · meilleur départ dans la marge." : ""} ${benchmark}</text>
  <text x="60" y="858" font-size="23">${comparisonNote}</text>
  <text x="60" y="932" font-size="30" font-weight="bold">${date(day.date)}</text>
  ${
    compareWalks
      ? `<text x="1140" y="932" text-anchor="end">Pluie pendant la balade · ${clock(departure)} – ${clock(departure + duration)}</text>
  ${strip}
  ${frame(departure)}`
      : ""
  }
  <g transform="translate(0 ${shift})">
  <text x="1140" y="932" text-anchor="end">${dayResult}</text>
  ${strip}${hours}
  ${day.complete ? frame(walk ?? departure, walk !== null && day.flex === null) : ""}
  <text x="60" y="1086">0 mm en jaune · Pluie en bleu · Données manquantes hachurées · Pas de 6 min</text>
  ${lines.join("")}
  </g>
  ${panel ? `<g transform="translate(0 ${panelTop})">${panel.svg}</g>` : ""}
  <g transform="translate(0 ${footer})" font-size="22">
    <rect width="1200" height="196" fill="#eaf5fa"/>
    <text x="60" y="40">Station ${escape(site.station)} · Mesures avec contrôle de premier niveau (code 9) · ${provisional} sur ${90 * total}.</text>
    <text x="60" y="78">Dates complètes sans le code 9 · ${strict.complete} sur ${coverage.total}. Mesures à la station, pas de prévision.</text>
    <text x="60" y="119">Météo-France · précipitations en 6 minutes · Licence Ouverte 2.0 · extraction du ${date(retrieved)}</text>
    <text x="1140" y="159" text-anchor="end">Données · ${escape(digest.slice(0, 12))}</text>
    <text x="60" y="159" font-weight="bold">Dehors quand même · eberkut.github.io/dataviz/dehors-quand-meme/</text>
  </g>
  </g>
  </g>
</svg>`;
}
