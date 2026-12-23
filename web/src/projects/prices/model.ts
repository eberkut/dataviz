import type { Data } from "./schema";
export type { Data } from "./schema";
export const packs = ["vrac", "filet"] as const;
export type Pack = (typeof packs)[number];
export type Market = Data["series"][number]["market"];
export type State = {
  sort: "gap" | "name" | "share";
  product: string;
  pack: Pack;
  month: number;
  premium: number;
  matched: boolean;
  thursday?: string;
};
export const initial: State = {
  sort: "gap",
  product: "courgette",
  pack: "vrac",
  month: 6,
  premium: 0,
  matched: true,
};
export const months =
  "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(
    " ",
  );
export const formats = { vrac: "En vrac", filet: "En filet de 1 kg" };
export const credit = "FranceAgriMer / RNM · Détail GMS";
export const euro = (n: number) =>
  (n / 100).toFixed(2).replace(".", ",") + " €/kg";
export const signedGap = (n: number | null) =>
  n === null ? "—" : (n > 0 ? "+" : "") + euro(n);
export const french = (date: string) => date.split("-").reverse().join("/");
export function courgettePack(key: string) {
  return packs.find((pack) => key === "courgette-" + pack);
}
export function products(data: Data) {
  const options = data.series
    .filter((series) => !courgettePack(series.key))
    .map(({ key, name, market }) => ({ key, name, market }));
  options.push({
    key: "courgette",
    name: "Courgette longue verte",
    market: "2502",
  });
  return options.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
export function readState(query: URLSearchParams, data: Data): State {
  const product =
    products(data).find((s) => s.key === query.get("produit"))?.key ??
    initial.product;
  const month = Number(query.get("mois"));
  const sort = query.get("tri");
  const date = query.get("jeudi");
  const amount = query.get("prime") ?? "";
  const [whole = "0", fraction = ""] = amount.split(".");
  const premium = /^\d+(\.\d{1,2})?$/.test(amount)
    ? Math.min(
        200,
        5 *
          Math.round(
            (Number(whole) * 100 + Number(fraction.padEnd(2, "0"))) / 5,
          ),
      )
    : 0;
  return {
    product,
    sort: sort === "name" || sort === "share" ? sort : "gap",
    ...(date && data.weeks.includes(date) && Number(date.slice(5, 7)) === month
      ? { thursday: date }
      : {}),
    month:
      Number.isInteger(month) && month >= 1 && month <= 12
        ? month
        : initial.month,
    pack:
      product === "courgette" && query.get("format") === "filet"
        ? "filet"
        : "vrac",
    premium,
    matched: product === "courgette" && query.get("commun") !== "0",
  };
}
export function latestObservation(data: Data, market: Market) {
  const series = data.series.filter((s) => s.market === market);
  return data.weeks.findLast((_, i) =>
    series.some((s) => s.values[i]!.some((value) => value !== null)),
  );
}

export function stale(data: Data, now: number, market: Market) {
  const latest = latestObservation(data, market);
  return !latest || now - Date.parse(latest) >= 21 * 86400000;
}

export function queryOf(s: State, edition: string, sha256?: string) {
  const q = new URLSearchParams({
    produit: s.product,
    mois: String(s.month),
    prime: (s.premium / 100).toFixed(2),
    edition,
  });
  if (s.sort !== "gap") q.set("tri", s.sort);
  if (sha256) q.set("sha256", sha256);
  if (s.thursday) q.set("jeudi", s.thursday);
  if (s.product === "courgette") {
    q.set("format", s.pack);
    q.set("commun", s.matched ? "1" : "0");
  }
  return "?" + q;
}
export function selected(data: Data, s: State) {
  const key = s.product === "courgette" ? "courgette-" + s.pack : s.product;
  return data.series.find((item) => item.key === key)!;
}
export function observations(data: Data, s: State, month?: number) {
  const series = selected(data, s);
  const other =
    s.product === "courgette" && s.matched
      ? selected(data, { ...s, pack: s.pack === "vrac" ? "filet" : "vrac" })
      : null;
  const rows = [];
  for (const [i, date] of data.weeks.entries()) {
    const calendarMonth = Number(date.slice(5, 7));
    if (month && calendarMonth !== month) continue;
    const [fr, foreign] = series.values[i]!;
    const gap = fr === null || foreign === null ? null : fr - foreign;
    const status =
      gap === null
        ? "missing"
        : other?.values[i]?.includes(null)
          ? "excluded"
          : gap <= 0
            ? "lower"
            : gap <= s.premium
              ? "within"
              : "higher";
    rows.push({
      date,
      month: calendarMonth,
      fr,
      foreign,
      gap,
      status,
    } as const);
  }
  return rows;
}
export type Row = ReturnType<typeof observations>[number];
export const descriptions = {
  missing: "Prix manquant",
  excluded: "Autre format incomplet",
  lower: "Prix français inférieur ou égal",
  within: "Supplément accepté",
  higher: "Supplément dépassé",
  future: "Hors période",
};

function comparableWeeks(data: Data, s: State, pack: Pack) {
  const series = selected(data, { ...s, pack });
  return data.weeks.filter(
    (date, i) =>
      Number(date.slice(5, 7)) === s.month && !series.values[i]!.includes(null),
  ).length;
}

function support(count: number) {
  if (!count) return "aucune semaine comparable";
  return count === 1
    ? "une seule semaine comparable"
    : count + " semaines comparables";
}

function missingPrices(rows: Row[]) {
  const domestic = rows.filter((row) => row.fr !== null).length;
  const imported = rows.filter((row) => row.foreign !== null).length;
  if (!domestic && !imported) return "Aucun prix relevé ce mois-ci.";
  if (domestic && imported)
    return "Les prix français et importés ont été relevés à des semaines différentes.";
  const count = domestic || imported;
  const origin = domestic ? "français" : "importé";
  const missing = domestic ? "importé" : "français";
  return `Prix ${origin} relevé ${count} jeudi${count > 1 ? "s" : ""} sur ${rows.length}. Aucun prix ${missing} relevé.`;
}

function coverage(
  data: Data,
  s: State,
  rows: Row[],
  total: number,
  own: number,
) {
  let alternative: Pack | undefined;
  let basis: string;
  if (s.product === "courgette" && (!s.matched || !total)) {
    const other = s.pack === "filet" ? "vrac" : "filet";
    const otherWeeks = comparableWeeks(data, s, other);
    const loose = s.pack === "vrac" ? own : otherWeeks;
    const net = s.pack === "filet" ? own : otherWeeks;
    if (s.matched && (own || otherWeeks)) alternative = own ? s.pack : other;
    if (!own) {
      const current = s.pack === "filet" ? "En filet" : "En vrac";
      basis = current + " · " + missingPrices(rows);
      if (otherWeeks)
        basis +=
          (other === "filet" ? " En filet, " : " En vrac, ") +
          support(otherWeeks) +
          ".";
    } else {
      basis =
        loose >= 5 && net >= 5 && !s.matched
          ? "Chaque format est comparé sur les semaines où les deux prix sont connus."
          : "En vrac, " + support(loose) + ". En filet, " + support(net) + ".";
    }
  } else if (total === 0) {
    basis = missingPrices(rows);
  } else if (total < 5) {
    basis = "Échantillon limité à " + support(total) + ".";
  } else {
    basis = s.matched
      ? "Seules les semaines où les quatre prix sont connus sont retenues."
      : "Seules les semaines où les deux prix sont connus sont retenues.";
  }
  return { basis, alternative };
}

export function totals(rows: Row[]) {
  const valid = rows.filter(
    (w) => w.status !== "missing" && w.status !== "excluded",
  );
  const count = valid.filter((w) => w.status !== "higher").length;
  const additional = valid.filter((w) => w.status === "within").length;
  const total = valid.length;
  const average = total
    ? valid.reduce((sum, w) => sum + w.gap!, 0) / total
    : null;
  const result = total
    ? count + " semaine" + (count > 1 ? "s" : "") + " sur " + total
    : "Aucune semaine comparable";
  const years = new Set(valid.map((row) => row.date.slice(0, 4))).size;
  const latest = valid.at(-1)?.date;
  const period = latest
    ? `${years} année${years > 1 ? "s" : ""} · dernière comparaison le ${french(latest)}`
    : "";
  return { valid, count, additional, total, average, result, period };
}

export function stats(data: Data, s: State) {
  const rows = observations(data, s, s.month);
  const { valid, ...numbers } = totals(rows);
  const { total } = numbers;
  const lastPair = valid.at(-1)?.date;
  const lastSurvey = rows.at(-1)?.date;
  const lastYear =
    lastPair && lastPair.slice(0, 4) !== lastSurvey?.slice(0, 4)
      ? lastPair.slice(0, 4)
      : null;
  const own = rows.filter((w) => w.gap !== null).length;
  const hasQuote = rows.some((w) => w.fr !== null || w.foreign !== null);
  const support = coverage(data, s, rows, total, own);
  if (total && !numbers.count) {
    const minimum = Math.min(...valid.map((row) => row.gap!));
    support.basis +=
      " Le prix français dépassait le prix importé d’au moins " +
      euro(minimum) +
      ".";
  } else if (total - numbers.count === 1) {
    const over = valid.find((row) => row.status === "higher")!;
    support.basis +=
      " Seul dépassement le " +
      french(over.date) +
      " : " +
      signedGap(over.gap) +
      " par rapport au prix importé.";
  }
  if (lastYear)
    support.basis +=
      " Dernière comparaison en " + months[s.month - 1] + " " + lastYear + ".";
  const unit = total
    ? total === 1
      ? "semaine"
      : "semaines"
    : own
      ? "0 en commun"
      : hasQuote
        ? "prix incomplets"
        : "sans prix";
  return {
    rows,
    ...numbers,
    unit,
    own,
    lastYear,
    ...support,
  };
}

export function roundedMean(mean: number | null) {
  if (mean === null) return null;
  return Math.sign(mean) * Math.round(Math.abs(mean)) || 0;
}

export function juneYears(data: Data) {
  const dates = stats(data, initial)
    .rows.filter((w) => w.status !== "missing" && w.status !== "excluded")
    .map((w) => w.date.slice(0, 4));
  if (!dates.length) return "";
  return dates[0] === dates.at(-1) ? dates[0] : dates[0] + "–" + dates.at(-1);
}

export function headline(data: Data, state: State) {
  if (state.product === "courgette" && state.matched)
    return "Courgettes en " + months[state.month - 1] + ", vrac ou filet ?";
  return selected(data, state).name + " · " + months[state.month - 1];
}

export const comparisonCounts = /(\d+(?: semaines?)? sur \d+)/;
export function summary(data: Data, s: State) {
  const predicate = s.premium
    ? " ne dépassait pas le prix importé de plus de " +
      euro(s.premium) +
      " pendant"
    : " était inférieur ou égal au prix importé";
  const criterion = "Le prix français" + predicate;
  if (s.product !== "courgette") {
    const row = stats(data, s);
    if (!row.total) return "Aucune semaine comparable ce mois-ci.";
    if (!row.count) {
      const excess = s.premium ? " de plus de " + euro(s.premium) : "";
      const period =
        row.total === 1
          ? "la seule semaine comparable"
          : "les " + row.total + " semaines comparables";
      return (
        "Sur " +
        period +
        ", le prix français dépassait le prix importé" +
        excess +
        "."
      );
    }
    return criterion + " " + row.result + ".";
  }
  const loose = stats(data, { ...s, pack: "vrac" });
  const net = stats(data, { ...s, pack: "filet" });
  if (!loose.total && !net.total) {
    return s.matched
      ? "Aucune semaine commune aux deux formats ce mois-ci."
      : "Aucune semaine comparable ce mois-ci.";
  }
  if (!loose.total || !net.total) {
    const missing = loose.total ? "filet" : "vrac";
    const notice =
      s.pack === missing
        ? "Aucune semaine comparable en " + missing + ". "
        : "";
    const answer = loose.total
      ? loose.result + " en vrac."
      : net.result + " en filet de 1 kg.";
    return notice + criterion + " " + answer;
  }
  const comparison = s.matched
    ? (loose.total === 1
        ? "Sur le seul jeudi commun, le prix français"
        : "Sur les mêmes jeudis, le prix français") + predicate
    : criterion;
  return (
    comparison +
    " " +
    loose.result +
    " en vrac et " +
    net.count +
    " sur " +
    net.total +
    " en filet de 1 kg."
  );
}

export function seasonalProducts(data: Data, state: State) {
  const list = data.series
    .map((series) => {
      const view = { ...state, product: series.key, matched: false };
      const result = stats(data, view);
      return { series, ...result };
    })
    .filter(({ total }) => total > 0);
  list.sort((a, b) => {
    const difference = Number(a.total < 5) - Number(b.total < 5);
    if (difference) return difference;
    if (a.total >= 5) {
      if (state.sort === "gap" && a.average !== b.average)
        return a.average! - b.average!;
      if (state.sort === "share") {
        const rank = b.count * a.total - a.count * b.total;
        if (rank) return rank;
      }
    }
    return a.series.name.localeCompare(b.series.name, "fr");
  });
  return list;
}
