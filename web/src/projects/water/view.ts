import { escapeText } from "../../lib/markup";
import { ceiling, season, stream } from "./charts";
import {
  basinName,
  format,
  shareComparison,
  share,
  type Profile,
  type Selection,
} from "./model";
import { months, shortMonths, uses } from "./state";

const missing = "Usage non renseigné";
const zero = "Prélèvement nul ce mois-ci";
const name = (basin: string) => escapeText(basinName(basin));
const cubicMetres = (n: number) =>
  Math.round(n * 1_000_000).toLocaleString("fr-FR");
const amount = (n: number) =>
  n < 1
    ? `<strong>${cubicMetres(n)}</strong> <span class="unit">m³</span>`
    : `<strong>${format(n)}</strong> <span class="unit">million${n >= 2 ? "s" : ""} de m³</span>`;

function reading(litres: number | null, withdrawn: number | null) {
  if (withdrawn === null)
    return "Le modèle ne donne aucun volume pour cet usage dans ce bassin.";
  if (litres === null) return zero;
  if (litres === 0) return "Après arrondi, la consommation estimée est nulle.";
  if (litres === 100)
    return "Après arrondi, les volumes prélevé et consommé sont identiques.";
  const rounded = Math.round(litres);
  const volume =
    litres < 1
      ? "moins d’un litre"
      : litres > 99
        ? "plus de 99 litres"
        : `environ ${rounded} litre${rounded > 1 ? "s" : ""}`;
  return `Pour 100 litres prélevés, on consomme <strong>${volume}</strong>.`;
}

function balance({ current: c, byUse, state, allUses }: Selection) {
  const { litres, withdrawn, consumed } = c;
  const diagram =
    withdrawn === null
      ? `<p>${missing}</p>`
      : `<div class="fork">
 <div class="inlet"><h2>Eau prélevée</h2>${amount(withdrawn)}<p>L’eau puisée dans les rivières, les lacs et les nappes.</p></div>
 ${litres === null ? "<p>Impossible de ramener ce volume à 100 litres.</p>" : stream(litres)}
 <div class="outlets"><div><h2>Eau consommée</h2>${amount(consumed!)}<p>Elle ne revient pas directement au milieu naturel. Elle s’évapore, passe par les plantes ou entre dans la composition des produits.</p></div>
 <div><h2>Retour estimé</h2>${amount(withdrawn - consumed!)}<p>C’est la différence entre prélèvement et consommation. On ne sait ni où ni quand cette eau revient.</p></div></div></div>`;
  const rows = Object.entries({ ...byUse, "": allUses })
    .sort(([, a], [, b]) => (b.litres ?? -1) - (a.litres ?? -1))
    .map(([key, row]) => {
      const bar =
        row.litres === null
          ? `<small>${row.withdrawn === null ? missing : zero}</small>`
          : `<span class="meter"><i style="width:${row.litres}%"></i></span><b>${format(row.litres)} L</b>`;
      return `<button disabled data-use="${key}" aria-pressed="${key === state.use}"><span class="use-name">${uses[key]}</span>${bar}</button>`;
    });
  return `<div class="reading">${reading(litres, withdrawn)}</div>${diagram}
 <div class="compare"><div><h2>D’un usage à l’autre</h2><p>Volumes pour 100 litres prélevés.</p><p class="legend"><span>Consommation</span> <span>Retour estimé</span></p>
 <div class="next">${!state.use && !state.basin && state.month === 7 ? `<p>Juillet concentre ${share(c.consumptionShare)} de l’eau consommée dans l’année, contre ${share(c.withdrawalShare)} de l’eau prélevée.</p>` : ""}<button disabled data-view="almanach">Voir les douze mois →</button></div></div>
 <div id="uses">${rows.join("")}</div></div>`;
}

function calendar({ state, counts, profiles }: Selection) {
  const count = counts[state.month - 1];
  const minority = count.higher < count.lower ? "higher" : "lower";
  const exceptions =
    count[minority] > 0 && count[minority] <= 5
      ? profiles.filter(
          (p) => p.months[state.month - 1].comparison === minority,
        )
      : [];
  const month = months[state.month - 1];
  const unresolved = count.uncertain === count.eligible;
  const lead = unresolved
    ? `En ${month}, les chiffres sont trop arrondis pour trancher dans les ${count.eligible} bassins comparables.`
    : count.uncertain
      ? `En ${month}, l’arrondi peut expliquer l’écart dans ${count.uncertain} bassin${count.uncertain > 1 ? "s" : ""}. Impossible alors de savoir quelle part est la plus élevée.`
      : count.higher === count.eligible
        ? `Dans tous les bassins comparables, ${month} pèse davantage dans la consommation annuelle que dans les prélèvements annuels.`
        : count.higher === 0
          ? `En ${month}, la part de la consommation ne dépasse celle des prélèvements dans aucun bassin comparable.`
          : `Dans ${count.higher} bassin${count.higher > 1 ? "s" : ""}, ${month} pèse davantage dans la consommation annuelle que dans les prélèvements annuels.`;
  return `<div class="calendar">
  <h2>Les 40 bassins au fil des mois</h2>
  <p>Nombre de bassins où le mois pèse davantage dans la consommation annuelle que dans les prélèvements annuels, au-delà de l’arrondi.</p>
  <div id="calendar">${months
    .map((m, i) => {
      const { higher, eligible, uncertain } = counts[i];
      const unknown = uncertain === eligible;
      const label = unknown
        ? `Indéterminé dans les ${eligible} bassins`
        : `${higher} sur ${eligible}, ${uncertain} cas indéterminés`;
      return `<button data-month="${i + 1}" aria-pressed="${i + 1 === state.month}"><span class="sr">${m} · ${label}</span><span aria-hidden="true">${shortMonths[i]}<b>${unknown ? "—" : higher}</b>${uncertain ? `<span>(${uncertain})</span>` : ""}</span></button>`;
    })
    .join("")}</div>
 ${counts.some((c) => c.uncertain) ? "<small>Entre parenthèses, les cas indéterminés. Un tiret indique qu’on ne peut trancher dans aucun bassin.</small>" : ""}
 </div>
 <div class="tally"><h2>${unresolved ? "Indéterminé" : `${count.higher} sur ${count.eligible}`}</h2>
 <p>${lead}</p>${unresolved ? "" : `<small>Le mois pèse plus dans les prélèvements&nbsp;: ${count.lower}. Parts égales dans les données publiées&nbsp;: ${count.equal}.</small>`}
 <p id="exceptions">${exceptions.length ? `Part du mois plus élevée dans ${minority === "higher" ? "la consommation annuelle" : "les prélèvements annuels"}&nbsp;: ${exceptions.map((p) => `<button data-basin="${escapeText(p.basin)}">${name(p.basin)} →</button>`).join(" ")}` : ""}</p>
 ${count.zero || count.missing ? `<small>Hors comparaison&nbsp;: ${count.zero} avec un total annuel nul, ${count.missing} sans données.</small>` : ""}
 ${!state.use && state.month === 7 ? '<button data-month="8" data-basin="Charente">En août, seule la Charente fait exception →</button>' : ""}
 <button data-view="bassins">Comparer les profils →</button></div>`;
}

const legend = (consumption: string, withdrawals: string) =>
  `<p class="legend lines"><span>${consumption}</span> <span>${withdrawals}</span></p>`;
function almanach(s: Selection) {
  const { current, profile, state } = s;
  const max = ceiling([profile]);
  const annual = profile.annual;
  const volume = (
    label: string,
    part: number | null,
    n: number,
    total: number,
  ) =>
    `<p>${label} <b class="${part === null ? "undefined" : ""}">${share(part)}</b> ${total < 1 ? `${cubicMetres(n)}\u00a0m³ sur ${cubicMetres(total)}\u00a0m³` : `${format(n)} sur ${format(total)} million${total >= 2 ? "s" : ""} de m³`}</p>`;
  const month = months[state.month - 1];
  return `<h2>${month[0].toUpperCase() + month.slice(1)} dans le bilan annuel</h2>
 ${!state.use && !state.basin ? "<p>Dans la simulation de 2020, 24 bassins sur 40 concentrent plus de la moitié de leur consommation annuelle de juin à août. Si l’on exclut l’irrigation du calcul, aucun bassin ne dépasse ce seuil.</p>" : ""}
 <div class="year"><div>${
   annual?.withdrawn
     ? `${legend("Part de la consommation annuelle", "Part des prélèvements annuels")}<div class="plot"><span>${max}&nbsp;%</span>${season(profile, state.month, max)}<span>0&nbsp;%</span></div>
 <div class="axis" aria-hidden="true">${shortMonths.map((m, i) => `<span class="${i + 1 === state.month ? "selected" : ""}"><span>${m}</span><abbr>${m[0].toUpperCase()}</abbr></span>`).join("")}</div>`
     : annual
       ? "Aucun prélèvement sur l’année."
       : ""
 }</div>
 <div class="totals">${
   annual
     ? volume(
         "Consommation",
         current.consumptionShare,
         current.consumed!,
         annual.consumed,
       ) +
       volume(
         "Prélèvements",
         current.withdrawalShare,
         current.withdrawn!,
         annual.withdrawn,
       )
     : missing
 }
 <small class="${current.comparison === "uncertain" ? "" : "difference"}">${shareComparison(current)}</small>
 ${current.comparison === "higher" && current.consumed! < current.withdrawn! ? "<small>En volume, on consomme pourtant moins d’eau qu’on en prélève.</small>" : ""}
 ${!state.use && state.month === 8 && state.basin === "Charente" ? "<p>La Charente fait exception. Dans les 39 autres bassins, août pèse davantage dans la consommation.</p>" : ""}
 ${state.basin ? '<button data-basin="">Revenir à la France métropolitaine →</button>' : ""}</div>
 ${calendar(s)}</div>`;
}
function seasonalRows(profile: Profile) {
  const basin = name(profile.basin);
  if (!profile.annual)
    return `<tr><th scope="row">${basin}</th><td colspan="12"><span>${missing}</span></td></tr>`;
  function series(label: string, key: "consumptionShare" | "withdrawalShare") {
    const cells =
      profile.months[0][key] === null
        ? `<td colspan="12"><span>${share(null)}</span></td>`
        : profile.months
            .map(
              (row) =>
                `<td>${share(row[key])}${key === "consumptionShare" && row.comparison === "uncertain" ? " *" : ""}</td>`,
            )
            .join("");
    return `<tr><th scope="row">${basin}<br>${label}</th>${cells}</tr>`;
  }
  return (
    series("Consommation", "consumptionShare") +
    series("Prélèvements", "withdrawalShare")
  );
}

function atlas(s: Selection) {
  const max = ceiling(s.profiles);
  const ordered = [...s.profiles].sort(
    (a, b) =>
      Number(b.basin === s.state.basin) - Number(a.basin === s.state.basin),
  );
  return `<h2>Les profils des bassins</h2>
 <p>De janvier à décembre, part de chaque mois dans le total annuel de chaque série. Choisissez un bassin pour voir ses volumes. Un astérisque signale un écart que l’arrondi peut expliquer.</p>
 <details id="seasons"><summary>Comparer les douze mois en chiffres</summary>
 <div class="scroll" tabindex="0" role="region" aria-label="Parts mensuelles par bassin">
 <table><caption><span>${uses[s.state.use]} · 2020 · Part de chaque mois dans le total annuel</span></caption>
 <thead><tr><th scope="col">Bassin et mesure</th>${months.map((m) => `<th scope="col">${m}</th>`).join("")}</tr></thead>
 <tbody>${ordered.map(seasonalRows).join("")}</tbody></table></div></details>
 <div class="atlas-key"><b>${months[s.state.month - 1]} 2020 · ${uses[s.state.use]}</b>${legend("Consommation", "Prélèvements")}<span>0–${max}&nbsp;%</span></div>
 <div id="profiles">${ordered
   .map((p) => {
     const row = p.months[s.state.month - 1];
     return `<button data-basin="${escapeText(p.basin)}" aria-pressed="${s.state.basin === p.basin}"><b>${name(p.basin)}</b>${p.annual ? `${p.annual.withdrawn ? season(p, s.state.month, max) : ""}<span>Consommation&nbsp;: ${share(row.consumptionShare)}</span><span>Prélèvements&nbsp;: ${share(row.withdrawalShare)}</span>${row.comparison === "uncertain" ? "<span>* Sens de l’écart incertain</span>" : ""}` : missing}</button>`;
   })
   .join("")}</div>`;
}
export function answer(s: Selection) {
  const { state } = s;
  return `<p class="eyebrow">${name(state.basin)} · ${months[state.month - 1]} 2020 · Simulation · ${uses[state.use]}</p>${state.view === "partage" ? balance(s) : state.view === "almanach" ? almanach(s) : atlas(s)}`;
}
export function monthly({ profile, state }: Selection) {
  const rows = profile.months.map((row, i) => {
    const cells =
      row.withdrawn === null
        ? `<td colspan="5">${missing}</td>`
        : `<td>${format(row.withdrawn)}</td><td>${share(row.withdrawalShare)}</td>
  <td>${format(row.consumed!)}</td><td>${share(row.consumptionShare)}${row.comparison === "uncertain" ? " · Écart explicable par l’arrondi" : ""}</td>
  <td>${format(row.withdrawn - row.consumed!)}</td>`;
    return `<tr${i === state.month - 1 ? ' aria-current="true"' : ""}><th scope="row">${months[i]}</th>${cells}</tr>`;
  });
  return `<caption>${name(state.basin)} · ${uses[state.use]} · 2020 · Volumes en millions de m³ et parts des totaux annuels</caption>
 <thead><tr><th>Mois</th><th>Prélèvement</th><th>Part des prélèvements annuels</th><th>Consommation</th><th>Part de la consommation annuelle</th><th>Retour estimé</th></tr></thead>
 <tbody>${rows.join("")}</tbody>`;
}
