import {
  clock,
  departureModes,
  departures,
  hour,
  startRanges,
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
const escapeText = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

export const introduction =
  "Combien de jours pouvait-on marcher au sec entre 9 h et 18 h ? Comparez un départ à heure fixe avec une balade décalée pour éviter la pluie.";

export function lead(state: State, result: Study) {
  if (
    state.station !== "17300009" ||
    state.date !== "01-10" ||
    state.days !== 7 ||
    state.duration !== 180 ||
    !result.coverage.eligible
  )
    return introduction;
  const rainy = result.rows.filter(
    (d) => d.complete && d.slots.some((v) => v === 2 || v === 4),
  );
  const recovered = rainy.filter((d) => d.any !== null).length;
  const dry = result.coverage.complete - rainy.length;
  return `À La Rochelle, du 10 au 16 janvier de 2006 à 2025, il a plu entre 9 h et 18 h pendant ${rainy.length} des ${result.coverage.complete} journées observées. Sur ${recovered} de ces ${rainy.length} journées, on pouvait quand même marcher trois heures au sec. Avec les ${dry} journées sans pluie, cela fait ${result.counts.any} jours sur ${result.coverage.complete}.`;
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
      return `<div class="score"><b>${departureModes[i]}</b> <span>${label}</span> <strong>${n}</strong> <small>sur ${coverage.complete}</small><i style="--pct:${(100 * n) / coverage.complete}%"></i></div>`;
    })
    .join("");
}
export function qualityNote(result: Study) {
  if (!result.provisional) return "Qualité des relevés";
  const share = (
    result.provisional /
    (90 * result.coverage.complete)
  ).toLocaleString("fr-FR", { style: "percent", maximumFractionDigits: 2 });
  return (
    share +
    " des relevés n’ont eu qu’un premier contrôle." +
    (result.strict.complete === 0 ? " Sans eux, aucune journée complète." : "")
  );
}

export function quality(study: Study) {
  const total = study.coverage.complete * 90;
  if (!total) return "Aucune journée entièrement renseignée.";
  const strict = study.strict;
  return `Sur les ${total.toLocaleString("fr-FR")} relevés des journées complètes, ${study.provisional.toLocaleString("fr-FR")} portent le code 9 (premier niveau de contrôle). Sans ces relevés, ${strict.complete === 0 ? "aucune journée n’est complète." : "il reste " + days(strict.complete) + (strict.eligible ? "." : ", trop peu pour une estimation.")}`;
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
  if (!b.count) return "Aucun horaire ne permettait cette balade au sec.";
  const tie = r.curve.filter((v) => v === b.count).length;
  const delta = r.counts.any - b.count;
  const fixed =
    s.departure === b.start
      ? ""
      : ` Par rapport à ${hour(s.departure).replaceAll(" ", "\u00a0")}, on gagne ${days(b.recovered)} et on en perd ${b.lost}.`;
  const moving = delta
    ? `En adaptant le départ chaque jour aux averses, on passe de ${b.count} à ${days(r.counts.any)} au sec, soit ${days(delta)} de plus.`
    : "Changer d’heure chaque jour ne fait gagner aucune journée.";
  const outside =
    s.flex !== "any" &&
    ((s.later && b.start < s.departure) ||
      Math.abs(b.start - s.departure) > s.flex);
  const limit = outside ? " Cet horaire est hors de votre marge." : "";
  return `<b>${clock(b.start)} · ${days(b.count)}</b>. ${tie > 1 ? `C’est le premier des ${tie} horaires fixes à égalité.` : "C’est le meilleur horaire fixe sur ces dates."}${limit}${fixed} <span>${moving}</span>`;
}
export function curve(s: State, r: Study) {
  const n = r.curve.length - 1;
  const x = (i: number) => (100 * i) / n;
  const low = Math.max(
    0,
    Math.min(...r.curve) - Math.ceil(r.coverage.complete * 0.05),
  );
  const high = r.coverage.complete;
  const gap = r.counts.any - r.best.count;
  const peak = x((r.best.start - 540) / 6);
  const y = (v: number) => (100 * (high - v)) / (high - low);
  const points = r.curve.map((v, i) => x(i) + "," + y(v)).join(" ");
  const pos = (s.departure - 540) / 6;
  const marker = (i: number, name: string) =>
    `<i class="${name}" style="top:${y(r.curve[i])}%;left:${x(i)}%"></i>`;
  return `<div class="plot" style="--step:${1000 / n}%" aria-hidden="true">
 <svg viewBox="0 0 100 100" preserveAspectRatio="none">
 <polygon points="0,100 ${points} 100,100" fill="#c9e2f1"/>
 <polyline points="${points}" stroke="#123954" fill="none" stroke-width="3" vector-effect="non-scaling-stroke"/>
 </svg>
 <div class="ceiling" style="top:${y(r.counts.any)}%"><span>Heure adaptée chaque jour · ${days(r.counts.any)}</span></div>
 ${r.best.count && (100 * gap) / (high - low) >= 28 ? `<span class="peak-label" style="left:clamp(5.1em,${peak}%,100% - 5.1em);bottom:${100 - y(r.best.count)}%">${hour(r.best.start)} · ${days(r.best.count)}</span>` : ""}
 <div class="needle" style="left:${x(pos)}%;top:${y(r.counts.fixed)}%"></div>
 ${marker((r.best.start - 540) / 6, "peak")}${marker(pos, "current")}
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
function band(d: Day, s: State, detail = false) {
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
  const start = d.flex ?? (detail ? d.any : null);
  return `<svg aria-hidden="true" viewBox="0 0 90 10" preserveAspectRatio="none"><path fill="#2370ac" d="${wet}"/><path fill="#727884" d="${missing}"/>
 ${start === null ? "" : `<rect x="${(start - 540) / 6}" width="${s.duration / 6}" y="1" height="8" ${d.flex === null ? 'fill="none" stroke-dasharray="5 3"' : 'fill="#f8c451"'} stroke="#923b13" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`}</svg>`;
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
    if (d.flex !== null)
      text += ` Balade de ${hour(d.flex)} à ${hour(d.flex + s.duration)}.`;
    else if (!nearMiss || d.starts.length > 1)
      text += " Aucun départ dans la marge choisie.";
    if (nearMiss)
      text += ` En partant à ${hour(d.any - 6)}, la balade aurait inclus un relevé de pluie.`;
  }
  return `<b>${dayLabel(d.date)}</b><div class="daylight">${band(d, s, true)}<i style="left:${(s.departure - 540) / 5.4}%"></i></div><div class="ruler"><span>9 h</span><span>12 h</span><span>15 h</span><span>18 h</span></div><p>${text}</p>`;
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
export function calendar(rows: Day[], s: State, day: Day | null, heading = "") {
  let html = heading ? "<b>" + heading + "</b>" : "";
  for (const d of rows) {
    const label = shortDate.format(new Date(d.date));
    const strip = `<span>${label}</span>${band(d, s)}`;
    html += day
      ? `<button type="button" data-date="${d.date}" aria-label="${label} ${d.date.slice(0, 4)}" aria-pressed="${day === d}">${strip}</button>`
      : `<div>${strip}</div>`;
  }
  return '<div class="year">' + html + "</div>";
}
export function pair(site: Site, r: Study, other: Site, b: Study, s: State) {
  const shared = comparison(r, b);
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
  return (
    header +
    `<table><caption>Jours au sec · ${support}</caption><thead><tr><th>Départ</th>${names.map((name, i) => `<th scope="col"><span class="station-key">${i === 0 ? "A" : "B"}</span><span class="station-name">${name}</span></th>`).join("")}</tr></thead><tbody>${(["fixed", "flex", "any"] as const).map((key, i) => `<tr><th scope="row"><small>${departureModes[i]}</small>${labels[i]}</th><td>${shared.a[key]}</td><td>${shared.b[key]}</td></tr>`).join("")}</tbody></table><p>Sur les ${shared.slots.toLocaleString("fr-FR")} relevés par station aux dates communes, ${shared.provisional[0].toLocaleString("fr-FR")} n’ont eu qu’un premier contrôle (code 9) à ${names[0]} et ${shared.provisional[1].toLocaleString("fr-FR")} à ${names[1]}.</p>`
  );
}
