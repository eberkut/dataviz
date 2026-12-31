import { expect, it } from "vitest";
import snapshot from "../../../../../data/bytes/bytes.json";
import { snapshot as schema } from "../schema";
import { chart, mechanism, printRace } from "./graphic";
import {
  delivered,
  describe,
  opening,
  parameters,
  race,
  selection,
  starts,
  type Selection,
} from "./model";
const data = schema.parse(snapshot);
function run(options: Partial<Selection> = {}) {
  const state = { ...opening, ...options };
  expect(selection(parameters(state))).toEqual(state);
  return race(data, state);
}

it("bounds whole units, source identities and the shared clock", () => {
  expect(selection(new URLSearchParams())).toEqual(opening);
  for (const query of [
    "mb=2&mb=3",
    "bogus=1",
    "mb=999",
    "mb=1000001",
    "mb=1e5",
    "mbps=0",
    "mbps=1000001",
    "disk=off",
    "tape=unknown",
    "cartridge=lto8",
    "clock=10001",
    "clock=-1",
    "clock=00",
  ]) {
    expect(() => selection(new URLSearchParams(query))).toThrow();
  }
});

it("compares whole MB before rounding and carries the crossing into the still", () => {
  const r = run();
  expect(r.first).toBe(327);
  expect(r.last).toBeCloseTo(363.63636, 5);
  expect(r.rows.map((x) => x.sent)).toEqual([89925, 100000]);
  expect(r.crossing).toMatchObject({ mb: 67760, seconds: 246.4 });
  expect(describe(r).target).toBe(67760);
  expect(describe(r).minMbps).toBe(2791);
  expect(describe(r).speed).toContain("about 2.79 Gbps");
  expect(r.tieMbps).toBeCloseTo(2790.993, 3);
  expect(printRace(r).graphic).toContain("89.925 GB");
  expect(printRace(r).title).toBe("Tape wins by 36.64 s.");
  expect(chart(r, 350).graphic).toContain("67.76 GB");
  expect(chart(run({ mb: 90000 }), 324).graphic).not.toContain("67.76 GB");
  const exact = run({ mb: 67760, mbps: "uncapped" });
  expect(exact.winner).toBe("Tie");
  expect(describe(exact).reason).toContain("last byte");
  expect(describe(exact).speed).toContain("3,200");
  expect(describe(run({ mb: 67759 })).speed).toContain("uncapped");
  expect(run({ mb: 67761 }).winner).toBe("Tape");
  expect(run({ mbps: 2790 }).winner).toBe("Disk");
  const near = run({ mbps: 2791 });
  expect(near.gap * 1000).toBeCloseTo(0.749, 3);
  expect(printRace(near).title).toBe("Near tie.");
  expect(printRace(near).subtitle).toContain("Tape leads");
  expect(delivered(0.2, 1000)).toBe("Under 1 MB");
  expect(delivered(999.99, 1000)).toBe("Under 1 GB");
});

it("preserves the head start when both rates are capped", () => {
  const restricted = run({ mbps: 2500 });
  expect(restricted.rows[1].finish).toBe(397);
  expect(restricted.crossing?.mb).toBeCloseTo(176458.333, 3);
  expect(describe(restricted).title).toContain("Disk wins");
  expect(describe(run({ mbps: 2201 })).crossing).toContain("capacity");
  expect(describe(run({ mbps: 2220 })).crossing).toContain("selector");
  for (const mbps of [1, 1000, 2200]) {
    const r = run({ mbps, mb: 1000000 });
    expect(r.gap).toBe(77);
    expect(describe(r).crossing).toContain("No crossing");
    expect(printRace(r).notes.join(" ")).toContain("1 TB");
  }
  const equal = run({ tape: "positioned", mbps: 2200 });
  expect(
    run({ tape: "positioned", mbps: 2200, clock: 50 }).rows[1].status,
  ).toBe("Reading");
  expect(describe(equal).crossing).toContain("every file");
  expect(describe(equal).speed).toContain("2,200");
  expect(describe(run({ tape: "positioned" })).reason).toContain("first byte");
});

it("holds waits fixed up to 1 TB, including standby and longer positioning", () => {
  for (const tape of starts) {
    const times = [1000, 5000, 100000, 1000000].map((mb) =>
      run({ mb, tape, cartridge: "lto10pa", disk: "standby" }),
    );
    for (const [i, row] of times[0].rows.entries()) {
      for (const [j, test] of times.entries()) {
        expect(test.rows[i].wait).toBe(row.wait);
        if (j)
          expect(test.rows[i].finish).toBeGreaterThan(
            times[j - 1].rows[i].finish,
          );
      }
    }
  }
  const standby = run({ disk: "standby", cartridge: "lto10pa", clock: 0 });
  expect(standby.rows.map((x) => x.wait)).toEqual([30, 85]);
  expect(standby.rows.map((x) => x.status)).toEqual(["Waiting", "Waiting"]);
  expect(standby.crossing?.mb).toBe(48400);
  expect(describe(run({ disk: "standby", tape: "load" })).reason).toContain(
    "reads faster",
  );
  expect(
    describe(run({ disk: "standby", tape: "load", mbps: 1000 })).reason,
  ).toContain("keeps");
  expect(run({ clock: 10000 }).rows.every((x) => x.status === "Finished")).toBe(
    true,
  );
  expect(run({ clock: 2000 }).first).toBe(run().first);
});

it("draws the clock and handles narrow scales and boundary annotations", () => {
  expect(mechanism(true)).not.toEqual(mechanism(false));
  for (const mb of [1000, 10000, 30000, 70000, 100000, 1000000]) {
    for (const mbps of [1, 2500, "uncapped"] as const) {
      const r = run({ mb, mbps, tape: "load" });
      expect(chart(r, 360).graphic).not.toMatch(/NaN|Infinity/);
      expect(printRace(r).graphic).toContain("Simulated clock");
    }
  }
  // The current drives cannot cross below 1 GB. Check the annotation
  // with a shorter illustrative wait and an almost exact link threshold.
  const altered = {
    ...data,
    hardware: data.hardware.map((d) => ({ ...d, load: 1, position: 0 })),
  };
  expect(describe(race(altered, opening)).crossing).toContain("below");
  const tiny = run({ mb: 1000000, mbps: 10000 });
  expect(describe({ ...tiny, near: true, gap: 0.0000001 }).reason).toContain(
    "under",
  );
});
