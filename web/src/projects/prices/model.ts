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
export const weekReference =
  "Le jeudi sert de repère pour les prix moyens de la semaine.";
export const credit = "FranceAgriMer / RNM · Détail GMS";
export const euro = (n: number) =>
  (n / 100).toFixed(2).replace(".", ",") + " €/kg";
export const signedGap = (n: number | null) =>
  n === null ? "—" : (n > 0 ? "+" : "") + euro(n);
export const french = (date: string) => date.split("-").reverse().join("/");
export function courgettePack(key: string) {
  return packs.find((pack) => key === "courgette-" + pack);
}
export function individual(state: State, key: string, month: number): State {
  const pack = courgettePack(key);
  return {
    ...state,
    month,
    matched: false,
    thursday: undefined,
    product: pack ? "courgette" : key,
    pack: pack ?? "vrac",
  };
}
// A survey month closes when the next survey Thursday falls outside it.
export function lastComparisonYear(end: string, latest?: string) {
  if (!latest) return null;
  const next = new Date(end);
  next.setUTCDate(next.getUTCDate() + 7);
  const year = Number(latest.slice(0, 4));
  const month = Number(latest.slice(5, 7));
  const complete = next.getUTCFullYear() - Number(month > next.getUTCMonth());
  return year < complete - 1 ? year : null;
}

export function seriesCalendar(data: Data, key: string) {
  const rows = observations(data, individual(initial, key, initial.month));
  const byMonth = months.map((_, i) => {
    const sample = totals(rows.filter((row) => row.month === i + 1));
    return {
      ...sample,
      recency: lastComparisonYear(
        data.weeks.at(-1)!,
        sample.valid.at(-1)?.date,
      ),
    };
  });
  const support = byMonth.map((item) => item.total);
  const best = support.indexOf(Math.max(...support)) + 1;
  return { rows, annual: totals(rows), byMonth, best };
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
const amountPattern = /^\d+(\.\d{1,2})?$/;
export function readState(query: URLSearchParams, data: Data): State {
  const product =
    products(data).find((s) => s.key === query.get("produit"))?.key ??
    initial.product;
  const requestedMonth = Number(query.get("mois"));
  const month =
    Number.isInteger(requestedMonth) &&
    requestedMonth >= 1 &&
    requestedMonth <= 12
      ? requestedMonth
      : initial.month;
  const sort = query.get("tri");
  const date = query.get("jeudi");
  const amount = query.get("prime") ?? "";
  const [whole = "0", fraction = ""] = amount.split(".");
  const premium = amountPattern.test(amount)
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
    month,
    pack:
      product === "courgette" && query.get("format") === "filet"
        ? "filet"
        : "vrac",
    premium,
    matched: product === "courgette" && query.get("commun") !== "0",
  };
}
export function adjustedOptions(query: URLSearchParams, state: State) {
  const amount = query.get("prime");
  return (
    (query.has("produit") && query.get("produit") !== state.product) ||
    (query.has("mois") && Number(query.get("mois")) !== state.month) ||
    (query.has("tri") && query.get("tri") !== state.sort) ||
    (query.has("format") && query.get("format") !== state.pack) ||
    (query.has("commun") &&
      query.get("commun") !== (state.matched ? "1" : "0")) ||
    (amount !== null &&
      (!amountPattern.test(amount) || Number(amount) !== state.premium / 100))
  );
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
export const limitLabel = (premium: number) =>
  premium ? "Dans la limite choisie" : "Sans surcoût";
export const descriptions = {
  missing: "Prix manquant",
  excluded: "Autre format incomplet",
  lower: "Sans surcoût",
  within: "Supplément accepté",
  higher: "Supplément dépassé",
  future: "Hors période",
};

// Use the next reachable slider value, including any gaps in the same five-cent interval.
export function nextThreshold(rows: Row[]) {
  const gaps = rows
    .filter((row) => row.status === "higher")
    .map((row) => row.gap!);
  const premium = Math.ceil(Math.min(...gaps) / 5) * 5;
  if (premium > 200) return;
  return { premium, extra: gaps.filter((gap) => gap <= premium).length };
}

export function showKey(key: string, state: State) {
  return (
    (key !== "excluded" || state.matched) &&
    (key !== "within" || state.premium > 0)
  );
}

function support(valid: Row[], possible: number, matched = false) {
  if (!valid.length) return "aucune semaine comparable";
  const first = valid[0]!;
  const years = [...new Set(valid.map((row) => row.date.slice(0, 4)))];
  const count =
    valid.length === 1 ? "une seule semaine" : valid.length + " semaines";
  const period =
    years.length === 1
      ? ", en " + months[first.month - 1] + " " + years[0]
      : years.length === 2
        ? ", en " + years.join(" et ")
        : " (" + years.length + " années, jusqu’en " + years.at(-1) + ")";
  return (
    count +
    (matched ? "" : valid.length === 1 ? " comparable" : " comparables") +
    " sur " +
    possible +
    period
  );
}

function missingPrices(rows: Row[]) {
  const domestic = rows.filter((row) => row.fr !== null).length;
  const imported = rows.filter((row) => row.foreign !== null).length;
  if (!domestic && !imported) return "Aucun prix relevé ce mois-ci.";
  if (domestic && imported)
    return "Les relevés des deux origines portent sur des semaines différentes.";
  const count = domestic || imported;
  const origin = domestic ? "français" : "importé";
  return `Seul le prix du produit ${origin} est connu (${count} semaine${count > 1 ? "s" : ""} sur ${rows.length}).`;
}

function coverage(data: Data, s: State, rows: Row[], valid: Row[], own: Row[]) {
  let alternative: Pack | undefined;
  let basis: string;
  let localBasis: string | undefined;
  if (s.product === "courgette" && (!s.matched || !valid.length)) {
    const other = s.pack === "filet" ? "vrac" : "filet";
    const otherWeeks = observations(
      data,
      { ...s, pack: other },
      s.month,
    ).filter((row) => row.gap !== null);
    if (s.matched && (own.length || otherWeeks.length))
      alternative = own.length ? s.pack : other;
    if (!own.length) {
      const current = s.pack === "filet" ? "En filet" : "En vrac";
      basis = current + " · " + missingPrices(rows);
      // The recovery button already gives the other format’s count.
      if (alternative) localBasis = basis;
      if (otherWeeks.length)
        basis +=
          (other === "filet" ? " En filet, " : " En vrac, ") +
          support(otherWeeks, rows.length) +
          ".";
    } else {
      const loose = s.pack === "vrac" ? own : otherWeeks;
      const net = s.pack === "filet" ? own : otherWeeks;
      basis =
        "En vrac, " +
        support(loose, rows.length) +
        ". En filet, " +
        support(net, rows.length) +
        ".";
    }
  } else if (!valid.length) {
    basis = missingPrices(rows);
  } else if (s.matched) {
    basis =
      "Les quatre prix sont connus pour " +
      support(valid, rows.length, true) +
      ".";
  } else {
    const sample = support(valid, rows.length);
    basis = sample.charAt(0).toUpperCase() + sample.slice(1) + ".";
  }
  return { basis, localBasis: localBasis ?? basis, alternative };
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
    ? `${years} année${years > 1 ? "s" : ""} · dernière comparaison · semaine du ${french(latest)}`
    : "";
  return { valid, count, additional, total, average, result, period };
}

export function stats(
  data: Data,
  s: State,
  rows = observations(data, s, s.month),
) {
  const { valid, ...numbers } = totals(rows);
  const { total } = numbers;
  const own = s.matched ? rows.filter((w) => w.gap !== null) : valid;
  const hasQuote = rows.some((w) => w.fr !== null || w.foreign !== null);
  const support = coverage(data, s, rows, valid, own);
  const pack = s.product === "courgette" ? formats[s.pack] + ", le " : "Le ";
  let exception = "";
  if (total && !numbers.count) {
    const minimum = Math.min(...valid.map((row) => row.gap!));
    exception =
      pack +
      "produit français coûtait au moins " +
      euro(minimum) +
      " de plus que le produit importé.";
  } else if (total - numbers.count === 1) {
    const over = valid.find((row) => row.status === "higher")!;
    exception =
      pack +
      "seuil n’a été dépassé que la semaine du " +
      french(over.date) +
      " (" +
      signedGap(over.gap) +
      " par rapport au produit importé).";
  }
  const unit = total
    ? total === 1
      ? "semaine"
      : "semaines"
    : own.length
      ? "0 en commun"
      : hasQuote
        ? "prix incomplets"
        : "sans prix";
  return {
    rows,
    ...numbers,
    unit,
    own: own.length,
    ...support,
    exception,
  };
}

export function roundedMean(mean: number | null) {
  if (mean === null) return null;
  return Math.sign(mean) * Math.round(Math.abs(mean)) || 0;
}

export function headline(data: Data, state: State) {
  if (state.product === "courgette" && state.matched)
    return "Courgettes en " + months[state.month - 1] + ", vrac ou filet ?";
  return selected(data, state).name + " · " + months[state.month - 1];
}

export const comparisonCounts = /(\d+(?: semaines?)? sur \d+)/;
export function summary(data: Data, s: State, row = stats(data, s)) {
  const predicate = s.premium
    ? " ne dépassait pas celui du produit importé de plus de " +
      euro(s.premium) +
      " pendant"
    : " ne dépassait pas celui du produit importé";
  const criterion = "Le prix français" + predicate;
  function outcome(
    sample: Pick<typeof row, "total" | "count" | "result">,
    label = "",
  ) {
    if (!sample.total) return "Aucune semaine comparable ce mois-ci.";
    if (sample.count && sample.count !== sample.total)
      return criterion + " " + sample.result + label + ".";
    const period =
      sample.total === 1
        ? "la seule semaine comparable"
        : "les " + sample.total + " semaines comparables";
    const comparison = s.premium
      ? "Le supplément pour le produit français" +
        label +
        (sample.count ? " ne dépassait pas " : " dépassait ") +
        euro(s.premium)
      : "Le produit français" +
        label +
        (sample.count ? " ne coûtait pas plus cher" : " coûtait plus cher") +
        " que le produit importé";
    return comparison + " pendant " + period + ".";
  }
  if (s.product !== "courgette") return outcome(row);
  const rows = observations(
    data,
    { ...s, pack: s.pack === "filet" ? "vrac" : "filet" },
    s.month,
  );
  const other = { rows, ...totals(rows) };
  const loose = s.pack === "vrac" ? row : other;
  const net = s.pack === "filet" ? row : other;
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
    return (
      notice +
      (loose.total
        ? outcome(loose, " en vrac")
        : outcome(net, " en filet de 1 kg"))
    );
  }
  if (s.matched && loose.total === 1) {
    const week = loose.rows.find(
      (w) => w.status !== "missing" && w.status !== "excluded",
    )!;
    const verdict = loose.count
      ? net.count
        ? "les deux formats respectaient le seuil choisi"
        : "seul le vrac respectait le seuil choisi"
      : net.count
        ? "seul le filet respectait le seuil choisi"
        : "les deux formats dépassaient le seuil choisi";
    return (
      "Les quatre prix ne sont connus que pour la semaine du " +
      french(week.date) +
      ". Cette semaine-là, " +
      verdict +
      "."
    );
  }
  if (!loose.count || !net.count) {
    const limit = s.premium
      ? "Avec un supplément maximal de " + euro(s.premium)
      : "Sans surcoût";
    const weeks = (
      { count, total, result }: Pick<typeof row, "total" | "count" | "result">,
      pack: string,
    ) =>
      count
        ? result + " en " + pack
        : `jamais en ${pack} (${total} semaine${total > 1 ? "s" : ""})`;
    return `${limit} pour les courgettes françaises · ${weeks(loose, "vrac")}, ${weeks(net, "filet de 1 kg")}.`;
  }
  const comparison = s.matched
    ? "Sur les mêmes semaines, le prix français" + predicate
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

// The market table compares each series on its own weeks. Only the count
// and the ranking can change while the reader moves the budget slider.
export function monthlyProducts(data: Data, month: number) {
  const items = data.series.flatMap((series) => {
    const view = individual(initial, series.key, month);
    const { valid, total, average, period } = totals(
      observations(data, view, month),
    );
    if (!total) return [];
    return [
      {
        series,
        total,
        average: average!,
        period,
        gaps: valid.map((w) => w.gap!),
      },
    ];
  });
  return { month, items };
}

export function seasonalProducts(
  products: ReturnType<typeof monthlyProducts>,
  state: Pick<State, "premium" | "sort">,
) {
  const list = products.items.map((product) => ({
    ...product,
    count: product.gaps.filter((gap) => gap <= state.premium).length,
  }));
  list.sort((a, b) => {
    const difference = Number(a.total < 5) - Number(b.total < 5);
    if (difference) return difference;
    if (a.total >= 5) {
      if (state.sort === "gap" && a.average !== b.average)
        return a.average - b.average;
      if (state.sort === "share") {
        const rank = b.count * a.total - a.count * b.total;
        if (rank) return rank;
      }
    }
    return a.series.name.localeCompare(b.series.name, "fr");
  });
  return list;
}
