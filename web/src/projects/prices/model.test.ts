import { pairedWeeks } from "./paired";
import { describe, expect, it } from "vitest";
import fixture from "../../../../tests/fixtures/prices.json";
import {
  type State,
  showKey,
  individual,
  seriesCalendar,
  nextThreshold,
  headline,
  monthlyProducts,
  adjustedOptions,
  seasonalProducts,
  summary,
  euro,
  signedGap,
  french,
  roundedMean,
  stale,
  initial,
  observations,
  packs,
  products,
  queryOf,
  latestObservation,
  limitLabel,
  lastComparisonYear,
  readState,
  stats,
} from "./model";
import { snapshot } from "./schema";

const data = snapshot.parse(fixture);
describe("weekly comparison", () => {
  it("labels the permitted premium rather than a total price", () => {
    expect(limitLabel(0)).toBe("Sans surcoût");
    expect(limitLabel(25)).toBe("Dans la limite choisie");
  });
  it("counts only closed survey months when dating old comparisons", () => {
    expect(lastComparisonYear("2026-12-17", "2024-12-05")).toBeNull();
    expect(lastComparisonYear("2026-12-31", "2024-12-05")).toBe(2024);
    expect(lastComparisonYear("2026-12-17", "2022-11-24")).toBe(2022);
    expect(lastComparisonYear("2026-12-17")).toBeNull();
  });
  it.each([
    [0, true, 16, 17, 3, 17],
    [25, true, 17, 17, 13, 17],
    [0, false, 17, 18, 8, 25],
  ] as const)("premium %i and matched %s", (premium, matched, ...expected) => {
    const counts = packs.flatMap((pack) => {
      const { count, total } = stats(data, {
        ...initial,
        premium,
        pack,
        matched,
      });
      return [count, total];
    });
    expect(counts).toEqual(expected);
  });
  it("keeps unavailable values out of the denominator", () => {
    const view = { ...initial, month: 1 };
    expect(stats(data, view)).toMatchObject({
      total: 0,
      average: null,
      result: "Aucune semaine comparable",
    });
  });
  it("distinguishes empty intersections, one-sided quotes and missing data", () => {
    const sample = structuredClone(data);
    const view = { ...initial, month: 1 };
    const loose = sample.series.find((s) => s.key === "courgette-vrac")!;
    expect(stats(sample, view).unit).toBe("sans prix");
    loose.values[0] = [120, null];
    expect(stats(sample, view).unit).toBe("prix incomplets");
    loose.values[0] = [120, 130];
    expect(stats(sample, view)).toMatchObject({
      total: 0,
      unit: "0 en commun",
    });
    expect(stats(sample, view).basis).toContain("une seule semaine comparable");
    expect(stats(sample, { ...view, matched: false }).total).toBe(1);
    loose.values[1] = [100, 130];
    expect(stats(sample, view).basis).toContain("2 semaines comparables");
  });
  it("shows each format’s support even when the selected format has no pairs", () => {
    const sample = structuredClone(data);
    const view = { ...initial, month: 1 };
    const net = sample.series.find((s) => s.key === "courgette-filet")!;
    expect(summary(sample, view)).toContain("Aucune semaine commune");
    const independent = { ...view, matched: false };
    expect(summary(sample, independent)).toContain("Aucune semaine comparable");
    expect(summary(sample, { ...independent, product: "ail-blanc" })).toContain(
      "Aucune semaine comparable",
    );
    net.values[0] = [120, 130];
    expect(stats(sample, view)).toMatchObject({ own: 0, alternative: "filet" });
    expect(stats(sample, view).basis).toContain(
      "En filet, une seule semaine comparable",
    );
    expect(summary(sample, independent)).toContain(
      "en filet de 1 kg ne coûtait pas plus cher",
    );
    const loose = sample.series.find((s) => s.key === "courgette-vrac")!;
    loose.values[1] = [150, 130];
    expect(stats(sample, view).alternative).toBe("vrac");
    net.values[1] = [100, 130];
    expect(stats(sample, view)).toMatchObject({
      total: 1,
      count: 0,
      unit: "semaine",
      result: "0 semaine sur 1",
    });
    expect(stats(sample, view).basis).toContain(
      "Les quatre prix sont connus pour une seule semaine",
    );
    expect(summary(sample, view)).toContain(
      "14/01/2021. Cette semaine-là, seul le filet",
    );
    expect(summary(sample, { ...view, premium: 20 })).toContain(
      "les deux formats respectaient",
    );
    net.values[1] = [160, 130];
    expect(summary(sample, view)).toContain("les deux formats dépassaient");
    expect(summary(sample, { ...view, premium: 20 })).toContain("seul le vrac");
    expect(summary(sample, independent)).toContain(
      "jamais en vrac (1 semaine)",
    );
    net.values[0] = [170, 130];
    expect(summary(sample, { ...independent, premium: 20 })).toContain(
      "1 semaine sur 1 en vrac, jamais en filet de 1 kg (2 semaines)",
    );
    expect(summary(sample, { ...independent, premium: 50 })).toContain(
      "0,50 €/kg",
    );
    net.values.fill([null, null]);
    expect(summary(sample, independent)).toContain("en vrac coûtait plus cher");
    net.values.fill([120, 130]);
    const netView = { ...independent, pack: "filet" as const };
    expect(stats(sample, netView).basis).toContain(
      "En vrac, une seule semaine comparable",
    );
    expect(stats(sample, netView).total).toBeGreaterThan(5);
  });
  it.each([
    ["vrac", "filet", "en filet de 1 kg"],
    ["filet", "vrac", "en vrac"],
  ] as const)(
    "leads with the missing %s comparison only when selected",
    (missing, available, label) => {
      const sample = structuredClone(data);
      const view = { ...initial, month: 1, matched: false, premium: 25 };
      const series = sample.series.find(
        (s) => s.key === "courgette-" + available,
      )!;
      series.values[0] = [125, 100];
      series.values[1] = [126, 100];
      const answer =
        "Le prix français ne dépassait pas celui du produit importé de plus de 0,25 €/kg pendant 1 semaine sur 2 " +
        label +
        ".";
      expect(summary(sample, { ...view, pack: missing })).toBe(
        "Aucune semaine comparable en " + missing + ". " + answer,
      );
      expect(summary(sample, { ...view, pack: available })).toBe(answer);
    },
  );
  it("describes the missing origin and disjoint survey dates", () => {
    const sample = structuredClone(data);
    const view = { ...initial, month: 1, product: "ail-blanc", matched: false };
    const series = sample.series.find((s) => s.key === view.product)!;
    const january = sample.weeks.filter((date) => date.slice(5, 7) === "01");
    series.values[0] = [130, null];
    series.values[1] = [125, null];
    expect(stats(sample, view).basis).toContain(
      `Seul le prix du produit français est connu (2 semaines sur ${january.length})`,
    );
    series.values[0] = [null, 100];
    expect(stats(sample, view).basis).toContain("semaines différentes");
    series.values[1] = [null, null];
    expect(stats(sample, view).basis).toContain(
      "Seul le prix du produit importé est connu (1 semaine sur",
    );
  });
  it("distinguishes an unreachable premium from a single week above budget", () => {
    const sample = structuredClone(data);
    const view = {
      ...initial,
      product: "fraise",
      matched: false,
      premium: 200,
    };
    const item = sample.series.find((s) => s.key === view.product)!;
    item.values = sample.weeks.map((date) => {
      if (date === "2022-06-02") return [449, 100];
      if (date === "2024-06-06") return [500, 100];
      return [null, null];
    });
    expect(stats(sample, view)).toMatchObject({
      count: 0,
      total: 2,
      period: "2 années · dernière comparaison · semaine du 06/06/2024",
      exception: expect.stringContaining("3,49 €/kg"),
    });
    expect(stats(data, initial).exception).toContain(
      "En vrac, le seuil n’a été dépassé que la semaine du 15/06/2023 (+0,02 €/kg",
    );
    const net = sample.series.find((s) => s.key === "courgette-filet")!;
    net.values = sample.weeks.map(() => [109, 100]);
    expect(stats(sample, { ...initial, pack: "filet" }).exception).toContain(
      "En filet de 1 kg, le produit français coûtait au moins 0,09 €/kg",
    );
    expect(stats(data, { ...initial, premium: 5 }).exception).not.toContain(
      "dépassé",
    );
  });
  it("counts additional qualifying weeks against the imported price", () => {
    const view = { ...initial, premium: 25 };
    expect(stats(data, view).additional).toBe(1);
    expect(stats(data, { ...view, pack: "filet" }).additional).toBe(10);
    expect(summary(data, view)).toContain(
      "le prix français ne dépassait pas celui du produit importé de plus de 0,25 €/kg pendant 17 semaines sur 17 en vrac et 13 sur 17 en filet",
    );
  });
  it("distinguishes a consistently higher French price from a missing comparison", () => {
    const sample = structuredClone(data);
    const item = sample.series.find((s) => s.key === "ail-blanc")!;
    const view = { ...initial, product: item.key, matched: false, month: 1 };
    item.values[0] = [130, 100];
    expect(summary(sample, view)).toBe(
      "Le produit français coûtait plus cher que le produit importé pendant la seule semaine comparable.",
    );
    expect(summary(sample, { ...view, premium: 30 })).toContain(
      "ne dépassait pas 0,30 €/kg",
    );
    item.values[1] = [140, 100];
    expect(summary(sample, { ...view, premium: 25 })).toBe(
      "Le supplément pour le produit français dépassait 0,25 €/kg pendant les 2 semaines comparables.",
    );
  });
  it("retains fractional means and rounds halves away from zero", () => {
    const sample = structuredClone(data);
    const loose = sample.series.find((s) => s.key === "courgette-vrac")!;
    loose.values.splice(0, 2, [100, 101], [100, 100]);
    expect(
      stats(sample, { ...initial, month: 1, matched: false }).average,
    ).toBe(-0.5);
    expect([-1.5, -0.5, -0.3, 0.5, 1.5].map(roundedMean)).toEqual([
      -2, -1, 0, 1, 2,
    ]);
  });
  it("orders equal displayed gaps by the underlying means, with sparse samples last", () => {
    const sample = structuredClone(data);
    sample.series = [
      { name: "A", gaps: [22, 22, 22, 22, 24] },
      { name: "B", gaps: [22, 22, 22, 22, 20] },
      { name: "C", gaps: [22, 22, 22, 22, 20] },
      { name: "F", gaps: [-10] },
      { name: "D", gaps: [-5, -5, -5, -5] },
      { name: "E", gaps: [] },
    ].map(({ name, gaps }) => ({
      ...data.series[0]!,
      key: name,
      name,
      values: sample.weeks.map((date) => {
        const gap = date.slice(5, 7) === "06" ? gaps.shift() : undefined;
        return gap === undefined ? [null, null] : [100 + gap, 100];
      }),
    }));
    const month = monthlyProducts(sample, 6);
    const names = (sort: State["sort"]) =>
      seasonalProducts(month, { sort, premium: 20 }).map(
        (item) => item.series.name,
      );
    expect(names("gap")).toEqual(["B", "C", "A", "D", "F"]);
    expect(names("share")).toEqual(["B", "C", "A", "D", "F"]);
    expect(names("name")).toEqual(["A", "B", "C", "D", "F"]);
  });
  it("dates older results and omits products without a comparison that month", () => {
    const sample = structuredClone(data);
    const item = sample.series[0]!;
    sample.series = [item];
    item.values = sample.weeks.map((date) =>
      date === "2022-06-02" ? [120, 130] : [null, null],
    );
    expect(monthlyProducts(sample, 6).items[0]).toMatchObject({
      period: expect.stringContaining("02/06/2022"),
    });
    expect(monthlyProducts(sample, 7).items).toEqual([]);
  });
  it("dates each format independently and counts nonconsecutive years", () => {
    const sample = structuredClone(data);
    const loose = sample.series.find((s) => s.key === "courgette-vrac")!;
    const net = sample.series.find((s) => s.key === "courgette-filet")!;
    loose.values = sample.weeks.map((date) =>
      date === "2022-07-07" ? [120, 130] : [null, null],
    );
    net.values = sample.weeks.map((date) =>
      ["2021-07-01", "2023-07-06", "2026-07-30"].includes(date)
        ? [120, 130]
        : [null, null],
    );
    const view = {
      ...initial,
      month: 7,
      matched: false,
      pack: "filet" as const,
    };
    expect(stats(sample, view).basis).toBe(
      "En vrac, une seule semaine comparable sur 27, en juillet 2022. En filet, 3 semaines comparables sur 27 (3 années, jusqu’en 2026).",
    );
    net.values[sample.weeks.indexOf("2026-07-30")] = [null, null];
    expect(stats(sample, view).basis).toContain(
      "2 semaines comparables sur 27, en 2021 et 2023.",
    );
    net.values.fill([null, null]);
    expect(stats(sample, { ...view, pack: "vrac" }).basis).toContain(
      "En filet, aucune semaine comparable.",
    );
  });
  it("ranks well-supported shares first even when their sample sizes differ", () => {
    const sample = structuredClone(data);
    sample.series = [
      { name: "A", total: 10, count: 5 },
      { name: "B", total: 5, count: 4 },
      { name: "C", total: 4, count: 4 },
    ].map(({ name, total, count }) => {
      let week = 0;
      return {
        ...data.series[0]!,
        name,
        key: name,
        values: sample.weeks.map((date) => {
          if (date.slice(5, 7) !== "06" || week >= total) return [null, null];
          return [week++ < count ? 90 : 110, 100];
        }),
      };
    });
    const month = monthlyProducts(sample, 6);
    const list = seasonalProducts(month, { ...initial, sort: "share" });
    expect(list.map(({ series }) => series.name)).toEqual(["B", "A", "C"]);
    const increased = seasonalProducts(month, { sort: "share", premium: 10 });
    expect(increased.map(({ series, count }) => [series.name, count])).toEqual([
      ["A", 10],
      ["B", 5],
      ["C", 4],
    ]);
    expect(list.map(({ count }) => count)).toEqual([4, 5, 4]);
  });
  it("compares each series independently and opens its best covered month", () => {
    const sample = structuredClone(data);
    const series = sample.series.find((s) => s.key === "courgette-filet")!;
    series.values = sample.weeks.map((date) =>
      date.endsWith("-02-04") ? [100, 100] : [null, 110],
    );
    const { annual, byMonth, best } = seriesCalendar(sample, series.key);
    expect(best).toBe(2);
    expect(byMonth[0]!.total).toBe(0);
    expect(byMonth[1]!.count).toBeGreaterThan(0);
    expect(annual.count).toBe(annual.total);
    expect(individual(initial, series.key, 2)).toMatchObject({
      product: "courgette",
      pack: "filet",
      matched: false,
      month: 2,
    });
    expect(individual(initial, "fraise", 3)).toMatchObject({
      product: "fraise",
      matched: false,
      pack: "vrac",
      month: 3,
    });
    series.values.fill([null, null]);
    expect(seriesCalendar(sample, series.key).annual.total).toBe(0);
  });
  it("names the selected month in the paired comparison", () => {
    expect(headline(data, { ...initial, month: 9 })).toBe(
      "Courgettes en septembre, vrac ou filet ?",
    );
  });
  it("flags a stale quote from day 21", () => {
    const day = 86400000;
    const time = Date.parse(latestObservation(data, "2502")!);
    expect(stale(data, time + 21 * day - 1, "2502")).toBe(false);
    expect(stale(data, time + 21 * day, "2502")).toBe(true);
  });
  it("includes ties and the exact premium", () => {
    const sample = structuredClone(data);
    sample.series
      .find((s) => s.key === "courgette-vrac")!
      .values.splice(0, 4, [220, 220], [220, 215], [220, 214], [220, null]);
    const rows = observations(sample, {
      ...initial,
      premium: 5,
      matched: false,
    });
    expect(rows.slice(0, 4).map((w) => w.status)).toEqual([
      "lower",
      "within",
      "higher",
      "missing",
    ]);
  });
  it("keeps matched support fixed as the premium rises", () => {
    let previous = [0, 0];
    for (let premium = 0; premium <= 200; premium += 5) {
      const result = packs.map((pack) =>
        stats(data, { ...initial, pack, premium }),
      );
      for (const [i, row] of result.entries()) {
        expect(row.total).toBe(17);
        expect(row.count).toBeGreaterThanOrEqual(previous[i]!);
        expect(row.count).toBeLessThanOrEqual(row.total);
      }
      previous = result.map((row) => row.count);
    }
  });
  it("reports both denominators and formats prices and dates for French readers", () => {
    expect(summary(data, initial)).toBe(
      "Sur les mêmes semaines, le prix français ne dépassait pas celui du produit importé 16 semaines sur 17 en vrac et 3 sur 17 en filet de 1 kg.",
    );
    expect(summary(data, { ...initial, matched: false })).toBe(
      "Le prix français ne dépassait pas celui du produit importé 17 semaines sur 18 en vrac et 8 sur 25 en filet de 1 kg.",
    );
    expect(euro(-6)).toBe("-0,06 €/kg");
    expect(euro(0)).toBe("0,00 €/kg");
    expect(french("2023-06-15")).toBe("15/06/2023");
    expect(roundedMean(null)).toBeNull();
  });
});
describe("links", () => {
  it("only groups the loose and netted courgettes in the product list", () => {
    const options = products(data);
    const keys = options.map(({ key }) => key);
    expect(keys.filter((key) => key.startsWith("courgette")).sort()).toEqual([
      "courgette",
      "courgette-bio",
    ]);
    expect(options).toHaveLength(data.series.length - 1);
    expect(options).toEqual(
      options.toSorted((a, b) => a.name.localeCompare(b.name, "fr")),
    );
    const view = readState(
      new URLSearchParams("produit=courgette-bio&format=filet&commun=1&mois=6"),
      data,
    );
    expect(view).toEqual({
      ...initial,
      product: "courgette-bio",
      matched: false,
    });
    const organic = data.series.find((s) => s.key === "courgette-bio")!;
    const comparable = organic.values.filter(
      (pair, i) => data.weeks[i]!.slice(5, 7) === "06" && !pair.includes(null),
    );
    expect(comparable.length).toBeGreaterThan(0);
    expect(stats(data, view).total).toBe(comparable.length);
    expect(
      readState(new URLSearchParams(queryOf(view, data.edition)), data),
    ).toEqual(view);
  });
  it("drops pack controls for a single-format product without changing its weekly count", () => {
    const view = readState(
      new URLSearchParams("produit=ail-blanc&format=filet&commun=1&mois=6"),
      data,
    );
    expect(view).toEqual({ ...initial, product: "ail-blanc", matched: false });
    expect(headline(data, view)).toBe("Ail blanc sec en vrac · juin");
    expect(summary(data, view)).toBe(
      "Le prix français ne dépassait pas celui du produit importé 10 semaines sur 26.",
    );
    const query = new URLSearchParams(queryOf(view, data.edition));
    expect(query.has("format")).toBe(false);
    expect(query.has("commun")).toBe(false);
    expect(readState(query, data)).toEqual(view);
  });
  it("round trips all valid premium steps", () => {
    for (let premium = 0; premium <= 200; premium += 5) {
      const state = {
        ...initial,
        premium,
        matched: false,
        pack: "filet" as const,
      };
      expect(
        readState(new URLSearchParams(queryOf(state, data.edition)), data),
      ).toEqual(state);
    }
  });
  it("accepts only Thursdays present in the selected month", () => {
    const query = new URLSearchParams("mois=6&jeudi=2021-06-10");
    const state = readState(query, data);
    expect(state.thursday).toBe("2021-06-10");
    expect(queryOf(state, data.edition)).toContain("jeudi=2021-06-10");
    query.delete("mois");
    expect(readState(query, data).thursday).toBe("2021-06-10");
    query.set("mois", "5");
    expect(readState(query, data).thursday).toBeUndefined();
  });
  it("distinguishes revisions of an edition", () => {
    expect(
      new URLSearchParams(queryOf(initial, data.edition, "a".repeat(64))).get(
        "sha256",
      ),
    ).toBe("a".repeat(64));
  });
  it("dates coverage by the most recent quote rather than the last slot", () => {
    const sample = structuredClone(data);
    for (const series of sample.series) series.values.fill([null, null]);
    expect(latestObservation(sample, "2502")).toBeUndefined();
    expect(stale(sample, Date.now(), "2502")).toBe(true);
    sample.series[0]!.values[1] = [null, 100];
    expect(latestObservation(sample, "2502")).toBe(sample.weeks[1]);
    sample.series.find((s) => s.market === "2503")!.values[10] = [220, null];
    const now = Date.parse(sample.weeks[10]!);
    expect(stale(sample, now, "2502")).toBe(true);
    expect(stale(sample, now, "2503")).toBe(false);
  });
  it.each(["name", "gap", "share"] as const)(
    "round trips the %s sort order",
    (sort) => {
      const params = new URLSearchParams(
        queryOf({ ...initial, sort }, data.edition),
      );
      expect(readState(params, data).sort).toBe(sort);
    },
  );
  it.each([
    ["", false],
    ["mois=06&prime=0.1&format=vrac&commun=1&tri=gap", false],
    ["produit=absent", true],
    ["mois=13", true],
    ["tri=bad", true],
    ["format=bad", true],
    ["commun=bad", true],
    ["commun=0", false],
    ["prime=0.16", true],
    ["prime=0.0e2", true],
    ["prime=3", true],
  ] as const)("detects adjusted options in %s", (query, expected) => {
    const params = new URLSearchParams(query);
    expect(adjustedOptions(params, readState(params, data))).toBe(expected);
  });
  it("normalizes tampered parameters", () => {
    expect(
      readState(
        new URLSearchParams(
          "produit=../&tri=hidden&mois=13&prime=0.1e2&format=x",
        ),
        data,
      ),
    ).toEqual(initial);
    expect(readState(new URLSearchParams("prime=99"), data).premium).toBe(200);
    expect(readState(new URLSearchParams("prime=0.29"), data).premium).toBe(30);
  });
});

it("shows which origin costs more and distinguishes parity from missing quotes", () => {
  expect(signedGap(-17)).toBe("-0,17 €/kg");
  expect(signedGap(19)).toBe("+0,19 €/kg");
  expect(signedGap(0)).toBe("0,00 €/kg");
  expect(signedGap(null)).toBe("—");
});

it("finds the next reachable premium and counts every newly affordable week", () => {
  const rows = stats(data, initial).rows;
  expect(nextThreshold(rows)).toEqual({ premium: 5, extra: 1 });
  const over = rows.find((row) => row.status === "higher")!;
  expect(
    nextThreshold([over, { ...over, gap: 5 }, { ...over, gap: 6 }]),
  ).toEqual({ premium: 5, extra: 2 });
  expect(nextThreshold([{ ...over, gap: 201 }])).toBeUndefined();
  expect(nextThreshold([])).toBeUndefined();
});

it("only explains calendar categories possible for the current comparison", () => {
  expect(showKey("within", initial)).toBe(false);
  expect(showKey("within", { ...initial, premium: 5 })).toBe(true);
  expect(showKey("excluded", initial)).toBe(true);
  expect(showKey("excluded", { ...initial, matched: false })).toBe(false);
  expect(showKey("missing", initial)).toBe(true);
});

describe("paired Thursdays", () => {
  it("distinguishes gaps by origin from differences between French prices", () => {
    const result = pairedWeeks(data, initial);
    expect(result).toMatchObject({
      smaller: 17,
      opposite: 13,
      cheaper: 4,
      min: -100,
      max: 100,
    });
    expect(result.common).toHaveLength(17);
    const { rows, joined, both } = result.withinBudget(0);
    expect(both).toBe(3);
    expect(joined).toEqual(
      result.common.map(({ loose, net }) => loose <= 0 && net <= 0),
    );
    expect(rows.map((row) => row.count)).toEqual([16, 3]);
    const june = result.common.findIndex((w) => w.date === "2026-06-04");
    expect(rows.map((row) => row.marks[june])).toEqual([true, false]);
    expect(result.withinBudget(25).rows.map((row) => row.count)).toEqual([
      17, 13,
    ]);
    expect(result.common).toContainEqual({
      date: "2026-06-04",
      loose: -17,
      net: 19,
      domestic: -26,
    });
    expect(
      pairedWeeks(data, { ...initial, premium: 200, pack: "filet" }).common,
    ).toEqual(result.common);
  });
  it("excludes incomplete pairs and counts neither ties nor zero as opposite signs", () => {
    const sample = structuredClone(data);
    for (const series of sample.series)
      series.values = sample.weeks.map((date) =>
        date === "2026-06-04" ? [100, 100] : [null, 100],
      );
    expect(pairedWeeks(sample, initial)).toMatchObject({
      smaller: 0,
      opposite: 0,
      cheaper: 0,
      min: -10,
      max: 10,
    });
  });
});
