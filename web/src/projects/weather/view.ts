import { escapeText } from "../../lib/markup";
import {
  clock,
  departureModes,
  departures,
  hour,
  startRanges,
  dayOutcome,
  dayKey,
  arrows,
  comparison,
  type Day,
  type State,
  type Study,
} from "./model";
import { siteLabel, type Site } from "./stations";

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const dayLabel = (date: string) => dateFormat.format(new Date(date));
export const months = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" }).format(
    Date.UTC(2008, i, 1),
  ),
);
export const marginLabel = (minutes: State["flex"]) =>
  minutes === "any"
    ? "Tous les horaires"
    : minutes === 0
      ? "Aucune"
      : minutes === 30
        ? "30 min"
        : minutes === 90
          ? "1 h 30"
          : minutes / 60 + " h";
const days = (n: number) => n + (n <= 1 ? " jour" : " jours");

export const introduction =
  "La même balade, à heure fixe ou en choisissant après coup l’heure de départ.";

export function lead(result: Study) {
  if (!result.coverage.eligible) return introduction;
  const { fixed, flex } = result.counts;
  return `À La Rochelle, sur les ${result.coverage.complete} journées étudiées du 10 au 16 janvier, on aurait gagné ${days(flex - fixed)} de balade au sec en choisissant après coup le départ entre 9 h et 11 h plutôt qu’à 10 h pile.`;
}

export function rainyDays(r: Study) {
  const rainy = r.rows.filter(
    (d) => d.complete && d.slots.some((v) => v === 2 || v === 4),
  );
  const recovered = rainy.filter((d) => d.any !== null).length;
  return { wet: rainy.length, recovered };
}

export function rainContext(r: Study) {
  const { wet, recovered } = rainyDays(r);
  if (!recovered || !r.coverage.eligible) return "";
  return `La station a enregistré de la pluie entre 9 h et 18 h pendant ${days(wet)}. On pouvait quand même marcher ${r.duration / 60} h au sec ${recovered} fois sur ${wet}.`;
}

export function scenario(state: State) {
  const start = dayLabel("2008-" + state.date).slice(0, -5);
  const range =
    state.days === 1 ? "Le " + start : "7 jours à partir du " + start;
  return range + " · " + state.duration / 60 + " h de marche";
}
export function period(site: Site, state: State, result: Study) {
  const { complete, total, years } = result.coverage;
  return `<strong>${escapeText(siteLabel(site))} · ${scenario(state)}</strong> <span>${site.altitude} m · Journées complètes : ${complete} sur ${total} (${years} ${years <= 1 ? "an" : "ans"})${state.days === 7 && state.date > "12-25" ? " · Dernière période arrêtée au 31 décembre 2025." : ""}</span>`;
}
export function answer(state: State, result: Study) {
  const { coverage, counts } = result;
  if (
    coverage.years < 10 &&
    (state.date === "02-29" || coverage.complete * 5 >= coverage.total * 4)
  )
    return `<p>Les journées complètes couvrent ${coverage.years} ${coverage.years === 1 ? "année" : "années"}. Il en faut au moins dix pour une estimation.</p>`;
  if (!coverage.eligible)
    return `<p>Trop peu de journées complètes pour une estimation. Il en faut au moins ${Math.ceil(0.8 * coverage.total)} sur ${coverage.total}, réparties sur dix ans ou plus. Changez de station ou de période.</p>`;
  return departures(state)
    .map((label, i) => {
      const n = [counts.fixed, counts.flex, counts.any][i];
      return `<div class="score"><b>${departureModes[i]}</b> <span>${label}</span> <strong>${n}</strong> <small>sur ${coverage.complete}</small></div>`;
    })
    .join("");
}
export function qualityNote(result: Study) {
  if (!result.provisional) return "Qualité des relevés";
  const n = result.coverage.complete - result.strict.complete;
  const count =
    n === 1
      ? "Une journée inclut"
      : result.strict.complete
        ? `${n} journées sur ${result.coverage.complete} incluent`
        : `Les ${n} journées incluent toutes`;
  return (
    count + " des relevés qui n’ont passé que le premier niveau de contrôle."
  );
}

export function quality(study: Study) {
  const total = study.coverage.complete * 90;
  if (!total) return "Aucune journée entièrement renseignée.";
  const strict = study.strict;
  const share = (study.provisional / total).toLocaleString("fr-FR", {
    style: "percent",
    maximumFractionDigits: 2,
  });
  return `Sur les ${total.toLocaleString("fr-FR")} relevés des journées complètes, ${study.provisional.toLocaleString("fr-FR")} portent le code 9 (premier niveau de contrôle), soit ${share}. Sans ces relevés, ${strict.complete === 0 ? "aucune journée n’est complète." : "il reste " + days(strict.complete) + (strict.eligible ? "." : ", trop peu pour une estimation.")}`;
}
export function benefit(s: State, r: Study) {
  const c = r.counts;
  if (!s.flex) return "Le départ reste fixe. Essayez une marge de 30 minutes.";
  const [fixed, allowed, full] = departures(s);
  if (fixed === allowed)
    return "Vous partez déjà au dernier horaire possible pour rentrer à 18 h.";
  if (allowed === full)
    return (
      "La marge couvre tous les départs possibles entre 9 h et " +
      hour(1080 - s.duration) +
      "."
    );
  const earlier = c.either - c.later;
  const gain = c.flex - c.fixed;
  const first = gain
    ? `${days(gain)} de plus qu’à ${clock(s.departure)}. `
    : "Cette marge ne fait gagner aucun jour. ";
  if (!gain && !earlier) return first.trim();
  if (!earlier) return first + "Partir plus tôt n’ajoute aucune journée.";
  if (s.later)
    return (
      first +
      `Si vous pouviez aussi avancer le départ, vous gagneriez ${days(earlier)}.`
    );
  return gain === 1
    ? "Un jour de plus en avançant le départ."
    : `${gain} jours de plus qu’à ${hour(s.departure)}, dont ${earlier} où il fallait partir plus tôt.`;
}
export function explainBest(s: State, r: Study) {
  const b = r.best;
  const outside =
    r.peak.count > b.count
      ? ` Hors de votre marge, le meilleur résultat est de ${days(r.peak.count)} à ${hour(r.peak.start)}.`
      : "";
  if (!b.count)
    return (
      (r.peak.count
        ? "Aucun départ au sec dans votre marge."
        : "Aucun horaire ne permettait cette balade au sec.") + outside
    );
  const tie = b.ties > 1 ? ` (${b.ties} horaires à égalité)` : "";
  const fixed =
    b.from === b.until
      ? "Seul départ autorisé."
      : b.start === s.departure
        ? "Votre horaire donne déjà le meilleur résultat dans cette plage."
        : `Par rapport à ${hour(s.departure)}, on gagne ${days(b.recovered)}${b.lost ? " et on en perd " + b.lost : ""}.`;
  const moving =
    b.from === b.until
      ? ""
      : r.counts.flex === b.count
        ? "Changer d’heure chaque jour dans cette plage n’ajoute aucune journée."
        : `Dans cette plage, en adaptant l’heure chaque jour, on passe de ${b.count} à ${days(r.counts.flex)} au sec.`;
  return `<b${b.start === s.departure ? ' class="chosen"' : ""}>${hour(b.start)} · ${days(b.count)}</b>${tie}. ${fixed}${moving ? " <span>" + moving + "</span>" : ""}${outside}`;
}
export function curve(s: State, r: Study) {
  const n = r.curve.length - 1;
  const x = (i: number) => (100 * i) / n;
  const low = Math.max(
    0,
    Math.min(...r.curve) - Math.ceil(r.coverage.complete * 0.05),
  );
  const high = r.coverage.complete;
  const gap = r.counts.any - r.peak.count;
  const peak = x((r.peak.start - 540) / 6);
  const y = (v: number) => (100 * (high - v)) / (high - low);
  const points = r.curve.map((v, i) => x(i) + "," + y(v)).join(" ");
  const pos = (s.departure - 540) / 6;
  const marker = (i: number, name: string) =>
    `<i class="${name}" style="top:${y(r.curve[i])}%;left:${x(i)}%"></i>`;
  return `<div class="plot" style="--step:${1000 / n}%" aria-hidden="true">
 <svg viewBox="0 0 100 100" preserveAspectRatio="none">
 <rect x="${x((r.best.from - 540) / 6)}" y="0" width="${x((r.best.until - r.best.from) / 6)}" height="100" fill="#d7efea"/>
 <polyline points="${points}" stroke="#123954" fill="none" stroke-width="3" vector-effect="non-scaling-stroke"/>
 </svg>
 <div class="ceiling" style="top:${y(r.counts.any)}%"><span>${departures(s)[2]} · ${days(r.counts.any)}</span></div>
 ${r.peak.count && (100 * gap) / (high - low) >= 28 ? `<span class="peak-label" style="left:clamp(5.1em,${peak}%,100% - 5.1em);bottom:${100 - y(r.peak.count)}%">${hour(r.peak.start)} · ${days(r.peak.count)}</span>` : ""}
 <div class="needle" style="left:${x(pos)}%;top:${y(r.counts.fixed)}%"></div>
 ${r.best.count && r.best.start !== s.departure ? marker((r.best.start - 540) / 6, "peak") : ""}${marker(pos, "current")}
 <span class="high">${high}</span><span class="low">${low}</span>
 ${Array.from({ length: n / 10 + 1 }, (_, i) => `<span class="tick${i % 2 ? " minor" : ""}" style="left:${x(i * 10)}%">${9 + i} h</span>`).join("")}</div>`;
}
export function earlierDay(r: Study, s: State) {
  const recovered = r.rows.filter((d) => d.flex !== null && d.later === null);
  return recovered.find((d) => d.starts.at(-1)! < s.departure) ?? recovered[0];
}
export function pickDay(r: Study, s: State) {
  return (
    r.rows.find((d) => d.date === s.selected) ??
    earlierDay(r, s) ??
    r.rows.find((d) => d.complete && !d.fixed && d.flex !== null) ??
    r.rows.find((d) => d.complete) ??
    r.rows[0]
  );
}
function band(
  d: Day,
  s: State,
  mode: "calendar" | "requested" | "dry" = "calendar",
) {
  let wet = "",
    missing = "";
  for (let i = 0; i < 90;) {
    const start = i;
    const status = (slot: number) => (slot === 0 ? 0 : slot % 2 ? 1 : 2);
    const value = status(d.slots[i++]);
    while (i < 90 && status(d.slots[i]) === value) i++;
    const path = `M${start} 0h${i - start}v10H${start}Z`;
    if (value === 0) missing += path;
    if (value === 2) wet += path;
  }
  const requested = mode === "requested";
  const start = requested
    ? s.departure
    : (d.flex ?? (mode === "dry" ? d.any : null));
  const frame = requested
    ? 'fill="none" stroke="#152c39" stroke-width="2.5"'
    : 'stroke="#923b13" stroke-width="1.6" ' +
      (d.flex === null
        ? 'fill="none" stroke-dasharray="5 3"'
        : 'fill="#f8c451"');
  return `<svg aria-hidden="true" viewBox="0 0 90 10" preserveAspectRatio="none"><path fill="#2370ac" d="${wet}"/><path fill="url(#missing-rain)" d="${missing}"/>
 ${start === null ? "" : `<rect x="${(start - 540) / 6}" width="${s.duration / 6}" y="1" height="8" ${frame} vector-effect="non-scaling-stroke"/>`}</svg>`;
}

function walkTiming(d: Day, s: State) {
  const ruler =
    '<div class="ruler"><span>9 h</span><span>12 h</span><span>15 h</span><span>18 h</span></div>';
  if (!d.complete) return `<div class="daylight">${band(d, s)}${ruler}</div>`;
  const walk = d.flex ?? d.any;
  const row = (start: number, result: string, mode: "requested" | "dry") =>
    `<div><span>${hour(start)}</span> – <span>${hour(start + s.duration)}</span> <strong>${result}</strong></div>${band(d, s, mode)}`;
  return `<div class="daylight walk-timing">
    ${d.fixed ? "" : row(s.departure, "Pluie", "requested")}
    ${walk === null ? "" : row(walk, d.flex === null ? "Au sec, hors marge" : "Au sec", "dry")}
    ${ruler}
  </div>`;
}

export function dayDetail(d: Day, s: State) {
  let text = "Relevés incomplets. Cette journée est écartée.";
  if (d.complete && !d.starts.length) text = "Aucun départ au sec.";
  if (d.any !== null) {
    const ranges = startRanges(d.starts).map(({ first, last }) =>
      first === last
        ? "à " + hour(first)
        : "de " + hour(first) + " à " + hour(last),
    );
    text =
      d.starts.length === 1
        ? "Un seul départ au sec, " + ranges[0]
        : "Départs au sec " +
          new Intl.ListFormat("fr-FR", { type: "disjunction" }).format(ranges);
    const nearMiss =
      d.flex === null && s.flex !== "any" && d.any === s.departure + s.flex + 6;
    if (nearMiss && d.starts.length === 1)
      text += ", six minutes au-delà de la marge";
    text += ".";
    if (d.flex === null && (!nearMiss || d.starts.length > 1))
      text += " Aucun départ dans la marge choisie.";
    if (nearMiss)
      text += ` En partant à ${hour(d.any - 6)}, on aurait eu de la pluie.`;
  }
  return `<b>${dayLabel(d.date)}</b>${walkTiming(d, s)}<p>${text}</p>`;
}
// A period belongs to its starting year, even when it runs into January.
export function weeks(r: Study, s: State) {
  const periods = [];
  for (let i = 0; i < r.rows.length; i += s.days) {
    const rows = r.rows.slice(i, i + s.days);
    const first = rows[0].date.slice(0, 4);
    const last = rows.at(-1)!.date.slice(0, 4);
    periods.push({ rows, label: first === last ? first : first + "–" + last });
  }
  return periods;
}
const shortDate = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
function outcome(d: Day) {
  if (!d.complete) return "journée incomplète, écartée";
  if (d.fixed) return "départ à l’heure prévue possible";
  if (d.flex !== null) return "départ possible en décalant dans la marge";
  if (d.any !== null) return "départ possible uniquement hors marge";
  return "aucun départ au sec";
}
export function dayField(s: State, r: Study, selected: Day) {
  const mark = (kind: ReturnType<typeof dayOutcome>) =>
    kind === "earlier" || kind === "later" || kind === "either"
      ? `<i class="shift" aria-hidden="true">${arrows[kind]}</i>`
      : `<i class="${kind}"></i>`;
  const key = dayKey(r)
    .filter(([, n]) => n)
    .map(
      ([kind, count, label]) => `<span>${mark(kind)}${count} ${label}</span>`,
    )
    .join("");
  const grid = weeks(r, s)
    .map(({ rows }) => {
      const year = rows[0].date.slice(0, 4);
      const marks = rows
        .map((d) => {
          const kind = dayOutcome(d, r);
          const title =
            dayLabel(d.date) +
            " · " +
            (kind === "earlier" || kind === "later" || kind === "either"
              ? {
                  earlier: "départ avancé uniquement",
                  later: "départ retardé uniquement",
                  either: "départ avancé ou retardé",
                }[kind] + " dans la marge"
              : outcome(d));
          return `<button data-date="${d.date}" aria-label="${title}" title="${title}" tabindex="${d === selected ? 0 : -1}" aria-pressed="${d === selected}">${mark(kind)}</button>`;
        })
        .join("");
      return `<div><span>${year}</span>${marks}</div>`;
    })
    .join("");
  return `<div class="field-key">${key}</div>
    <div class="day-grid${s.days === 1 ? " single" : ""}">${grid}</div>
    <small class="field-help">Un point par jour, dans l’ordre des dates. ${r.counts.flex > r.counts.fixed ? "Les flèches indiquent les décalages possibles dans la marge. " : ""}<span>Choisissez un jour pour voir les averses.</span></small>`;
}
export function calendar(rows: Day[], s: State, day: Day | null, heading = "") {
  let html = heading ? "<h3>" + heading + "</h3>" : "";
  for (const d of rows) {
    const label = shortDate.format(new Date(d.date));
    const strip = `<span aria-hidden="true">${label}</span>${band(d, s)}`;
    html += day
      ? `<button type="button" data-date="${d.date}" aria-label="${label} ${d.date.slice(0, 4)}, ${outcome(d)}" aria-pressed="${day === d}">${strip}</button>`
      : `<div>${strip}<span class="day-outcome">${dayLabel(d.date)}, ${outcome(d)}</span></div>`;
  }
  return '<div class="year">' + html + "</div>";
}
function timingDifference(rows: [Day, Day], names: string[]) {
  for (const i of [0, 1]) {
    const last = rows[i].starts.at(-1);
    const first = rows[1 - i].starts[0];
    if (last !== undefined && first !== undefined && last < first)
      return `${names[i]} · Dernier départ possible à ${hour(last)}. ${names[1 - i]} · Premier départ possible à ${hour(first)}.`;
  }
  return "Aucune heure de départ ne convenait aux deux stations ce jour-là.";
}

function pairedExample(rows: [Day, Day], names: string[], slots: number) {
  const starts = rows.map((row, i) => {
    const ranges = startRanges(row.starts);
    const label = ranges
      .map(({ first, last }) =>
        first === last ? hour(first) : hour(first) + "–" + hour(last),
      )
      .join(" ou ");
    const marks = ranges
      .map(
        ({ first, last }) =>
          `<i style="left:${(100 * (first - 540)) / (6 * slots)}%;width:${(100 * ((last - first) / 6 + 1)) / slots}%"></i>`,
      )
      .join("");
    return `<div><b>${names[i]}</b> · ${label || "aucun départ au sec"}</div><div class="start-track" aria-hidden="true">${marks}</div>`;
  });
  return `<div class="paired-day">${starts.join("")}<div class="paired-hours"><span>9 h</span><span>${hour(540 + (slots - 1) * 6)}</span></div></div>`;
}

export function pair(site: Site, r: Study, other: Site, b: Study, s: State) {
  const shared = comparison(r, b, s.selected);
  const labels = departures(s);
  const names = [site, other].map((value) => escapeText(siteLabel(value)));
  const header = [r, b]
    .map(({ coverage }, i) => {
      const key = shared.coverage.eligible
        ? `<b class="station-key">${i === 0 ? "A" : "B"} · </b>`
        : "";
      return `<p>${key}${names[i]} · Journées complètes : ${coverage.complete} sur ${coverage.total}.</p>`;
    })
    .join("");
  const { complete, total, years } = shared.coverage;
  const support = `${complete} ${complete <= 1 ? "date commune" : "dates communes"} sur ${total} (${years} ${years <= 1 ? "an" : "ans"})`;
  if (!shared.coverage.eligible)
    return (
      header +
      `<p><b>Comparaison indisponible.</b> ${support}. Il faut au moins 80 % des dates et dix années.</p>`
    );
  const { both, sameTime } = shared;
  const rows = (["fixed", "flex", "any"] as const)
    .map(
      (key, i) =>
        `<tr><th scope="row"><small>${departureModes[i]}</small>${labels[i]}</th><td>${shared.a[key]}</td><td>${shared.b[key]}</td></tr>`,
    )
    .join("");
  const stations = names
    .map(
      (name, i) =>
        `<th scope="col"><span class="station-key">${i === 0 ? "A" : "B"}</span><span class="station-name">${name}</span></th>`,
    )
    .join("");
  const distinct = both - sameTime;
  const overlap = both
    ? `La balade était possible aux deux stations <b>${days(both)} sur ${complete}</b>. `
    : "Aucune journée ne permettait la balade aux deux stations.";
  const timing = sameTime
    ? `On pouvait partir à la même heure ${days(sameTime)}. `
    : "";
  const difference = distinct
    ? `Il fallait partir à des heures différentes ${days(distinct)}.`
    : "";
  const groups = [
    ["Horaires différents", shared.different],
    [names[0] + " seulement", shared.onlyA],
    [names[1] + " seulement", shared.onlyB],
  ] as const;
  const selected = shared.example;
  const options = groups
    .filter(([, dates]) => dates.length)
    .map(
      ([label, dates]) =>
        `<optgroup label="${label.replaceAll('"', "&quot;")}">${dates
          .map(
            (datesPair) =>
              `<option value="${datesPair[0].date}"${datesPair === selected ? " selected" : ""}>${dayLabel(datesPair[0].date)}</option>`,
          )
          .join("")}</optgroup>`,
    )
    .join("");
  const example = selected
    ? `<label>Comparer les départs possibles<select id="paired-date">${options}</select></label><p>${timingDifference(selected, names)}</p>` +
      pairedExample(selected, names, r.curve.length)
    : "";
  const exceptions = (
    [
      [names[0] + " seulement", shared.onlyA.length],
      [names[1] + " seulement", shared.onlyB.length],
      ["Aucune des deux stations", shared.neither],
    ] as const
  )
    .map(([label, n]) => `<div><span>${label}</span><b>${days(n)}</b></div>`)
    .join("");
  return (
    header +
    `
    <table><caption>Jours au sec · ${support}</caption><thead><tr><th>Départ</th>${stations}</tr></thead><tbody>${rows}</tbody></table>
    <p>Les dates, la durée et les plages de départ sont identiques. L’heure de départ peut varier d’une station à l’autre.</p>
    <section class="overlap"><h3>Les jours au sec aux deux stations · ${labels[2]}</h3>
    <p>${overlap}${timing}${difference}</p>
    <div class="exceptions">${exceptions}</div>
    ${example}
    </section>
    <p>Sur les ${shared.slots.toLocaleString("fr-FR")} relevés par station aux dates communes, ${shared.provisional[0].toLocaleString("fr-FR")} n’ont eu qu’un premier contrôle (code 9) à ${names[0]} et ${shared.provisional[1].toLocaleString("fr-FR")} à ${names[1]}.</p>`
  );
}
