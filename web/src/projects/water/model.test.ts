import { describe, expect, it } from "vitest";
import raw from "../../../../data/water/water.json";
import { basinName, format, parseSnapshot, select, share } from "./model";
import { defaults, parameters, parseState, uses, type State } from "./state";

const data = parseSnapshot(raw);
const read = (query: string) => parseState(new URLSearchParams(query), data);
const lookup = (changes: Partial<State> = {}) =>
  select(data, { ...defaults, ...changes });

describe("Metropolitan accounts", () => {
  it("rejects extra national totals, incomplete series, invalid pairs and unreported non-energy uses", () => {
    const extra = { ...raw.basins, "France métropolitaine": raw.basins.Rhin };
    expect(() => parseSnapshot({ ...raw, basins: extra })).toThrow();
    const local = structuredClone(data);
    local.basins["France métropolitaine"] = local.basins.Rhin;
    delete local.basins.Rhin;
    expect(() => parseSnapshot(local)).toThrow();
    const copy = structuredClone(data);
    copy.basins.Rhin[0]![0] = [1, 2];
    expect(() => parseSnapshot(copy)).toThrow();
    copy.basins.Rhin[0]!.shift();
    expect(() => parseSnapshot(copy)).toThrow();
    copy.basins.Rhin[0] = null;
    expect(() => parseSnapshot(copy)).toThrow();
  });

  it("sums before dividing, with a different denominator for each annual share", () => {
    const { current, byUse, profile } = lookup();
    expect(profile.basin).toBe("");
    expect(current.withdrawn).toBe(3221.3);
    expect(current.consumed).toBe(1467.84);
    expect(format(current.withdrawn! - current.consumed!)).toBe("1 753,46");
    expect(current.litres).toBeCloseTo(45.57);
    expect(share(current.withdrawalShare)).toBe("10,46 %");
    expect(share(current.consumptionShare)).toBe("29,24 %");
    expect(current.comparison).toBe("higher");
    expect(Object.keys(byUse)).toHaveLength(7);
    expect(byUse.irrigation.litres).toBeCloseTo(86.89);
    expect(byUse.energie.litres).toBeCloseTo(4.04);
    expect(lookup({ use: "energie" }).allUses).toEqual(current);
  });

  it("treats shares that can meet at exactly 30% as uncertain", () => {
    const sample = structuredClone(data);
    const months = sample.basins.Rhin[0]!;
    months.fill([0, 0]);
    months[0] = [5, 1];
    const january = () =>
      select(sample, { ...defaults, basin: "Rhin", use: "canaux", month: 1 })
        .current.comparison;
    months[1] = [5, 4];
    expect(january()).toBe("uncertain");
    months[1] = [4, 4];
    expect(january()).toBe("lower");
  });

  it("allows identical monthly profiles within the rounding of Sambre irrigation", () => {
    const { counts, current, profile } = lookup({
      basin: "Sambre",
      use: "irrigation",
    });
    for (const row of profile.months)
      expect(Math.round(row.withdrawn! * 85)).toBe(
        Math.round(row.consumed! * 100),
      );
    expect(current.withdrawalShare! - current.consumptionShare!).toBeCloseTo(
      5.77,
    );
    expect(current.comparison).toBe("uncertain");
    expect(counts[6]).toMatchObject({
      uncertain: 40,
      higher: 0,
      lower: 0,
      equal: 0,
    });
  });

  it("identifies local exceptions without counting the national aggregate", () => {
    const { profiles, counts } = lookup();
    expect(profiles).toHaveLength(40);
    expect(counts.map((count) => count.higher)).toEqual([
      1, 0, 0, 4, 17, 28, 40, 39, 28, 1, 1, 0,
    ]);
    expect(
      profiles
        .filter((p) => p.months[7].comparison !== "higher")
        .map((p) => p.basin),
    ).toEqual(["Charente"]);
    expect(profiles[0].basin).toBe("Adour");
  });

  it("reconciles all 280 local profiles for every month", () => {
    for (const use of Object.keys(uses).filter(Boolean)) {
      const { profiles, counts } = lookup({ use });
      const eligible = use === "canaux" ? 23 : use === "energie" ? 16 : 40;
      const missing = use === "energie" ? 23 : 0;
      const withdrawnOnly = profiles.filter(
        (p) => p.annual?.withdrawn && !p.annual.consumed,
      );
      expect(withdrawnOnly).toHaveLength(use === "canaux" ? 5 : 0);
      for (const count of counts) {
        expect(count).toMatchObject({
          eligible,
          missing,
          zero: 40 - eligible - missing,
        });
        expect(count.higher + count.lower + count.equal + count.uncertain).toBe(
          eligible,
        );
      }
    }
  });

  it("keeps the withdrawal profile and the zero consumption split for Corsican canals", () => {
    const { profile, current } = lookup(
      read("bassin=Corse&usage=canaux&mois=7"),
    );
    expect(profile.annual).toEqual({ withdrawn: 3.44, consumed: 0 });
    expect(current).toMatchObject({
      withdrawn: 0.1,
      consumed: 0,
      litres: 0,
      consumptionShare: null,
      comparison: null,
    });
    expect(share(current.withdrawalShare)).toBe("2,91 %");
    expect(share(current.consumptionShare)).toBe(
      "Part indéfinie, total annuel nul",
    );
  });

  it("distinguishes zero totals from no source record", () => {
    const zero = lookup({ basin: "Seine aval", use: "canaux" });
    expect(zero.profile.annual).toEqual({ withdrawn: 0, consumed: 0 });
    expect(zero.current).toEqual({
      withdrawn: 0,
      consumed: 0,
      litres: null,
      withdrawalShare: null,
      consumptionShare: null,
      comparison: null,
    });
    const missing = lookup({ basin: "Corse", use: "energie" });
    expect(missing.profile.annual).toBeNull();
    expect(missing.profile.months).toHaveLength(12);
    expect(
      missing.profile.months.every((obs) =>
        Object.values(obs).every((v) => v === null),
      ),
    ).toBe(true);
    expect(missing.byUse.energie).toEqual(missing.current);
  });

  it("counts a zero month with positive annual totals as a tie without a split", () => {
    const { current, counts } = lookup({ basin: "Rhin", use: "energie" });
    expect(current).toEqual({
      withdrawn: 0,
      consumed: 0,
      withdrawalShare: 0,
      consumptionShare: 0,
      comparison: "equal",
      litres: null,
    });
    expect(counts[6].equal).toBeGreaterThan(0);
  });
});

describe("Water links", () => {
  it("omits defaults and ignores invalid fields independently", () => {
    expect(parameters(defaults).toString()).toBe("");
    expect(read("")).toEqual(defaults);
    expect(read("bassin=constructor&usage=toString&mois=13&vue=bad")).toEqual(
      defaults,
    );
    expect(read("bassin=Corse&mois=1.5")).toEqual({
      ...defaults,
      basin: "Corse",
    });
  });

  it("round-trips the workbook keys even for absent uses", () => {
    for (const view of ["almanach", "bassins"] as const) {
      for (const basin of Object.keys(data.basins)) {
        const state = { basin, view, month: 12, use: "energie" };
        expect(parseState(parameters(state), data)).toEqual(state);
      }
    }
    expect(basinName("")).toBe("France métropolitaine");
    expect(basinName("côtiers de Côte d''Azur")).toBe("côtiers de Côte d’Azur");
  });
});
