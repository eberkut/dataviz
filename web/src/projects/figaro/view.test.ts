import { it, expect } from "vitest";
import raw from "../../../../data/figaro/figaro.json";
import { parseSnapshot, select } from "./model";
import { defaults, type State } from "./state";
import {
  answer,
  connectionsTable,
  weave,
  across,
  residual,
  detail,
  focus,
  guide,
  leaders,
  ledger,
  originsTable,
  rankingTitle,
} from "./view";
const data = parseSnapshot(raw);
function view(change: Partial<State> = {}) {
  return select(data, { ...defaults, ...change });
}
it("keeps the unit, direction and comparison available alongside the chart", () => {
  expect(guide(view())).toContain("€100");
  expect(focus(view())).toBe("");
  expect(focus(view({ part: "home" }))).toMatch(/Home suppliers .*€.*to .*€/);
  expect(ledger(view())).toContain('aria-sort="ascending"');
  expect(detail(view())).toContain("equally");
  const de = view({
    view: "connections",
    origin: "DE",
    producer: "ES",
    sort: "origin",
    desc: true,
  });
  expect(guide(de)).toContain("Germany");
  expect(detail(de)).toContain("Annual output");
  expect(rankingTitle(de)).toContain("Germany");
  expect(ledger(de, true)).not.toContain("disabled");
  expect(ledger(de)).toContain("From Germany");
  expect(ledger(de)).toContain(">Home<");
  expect(ledger(de)).toContain('aria-sort="descending"');
  expect(focus(de)).toContain("€7.14");
});
it("marks tied contributions in both directions, including at the cutoff", () => {
  const trace = view({ year: "2022", origin: "CN", view: "connections" });
  expect(leaders(trace).slice(4)).toEqual([
    { code: "PL", value: "€5.20 (tie)" },
    { code: "PT", value: "€5.20 (tie)" },
  ]);
  const el = view({ industry: "C21", producer: "EL", view: "connections" });
  expect(guide(el)).toContain("Greece");
  expect(originsTable(el.producer!)).toContain("5 (tie)");
  expect(focus(el)).toBe("");
  expect(guide(view({ view: "connections" }))).toContain("largest");
});
it("preserves small amounts and names the excluded group", () => {
  const mt = view({ industry: "C30", producer: "MT" });
  expect(detail(mt)).toContain("€2.19m (below €5bn)");
  expect(ledger(mt)).toContain("€2.19m *");
  expect(originsTable(mt.producer!)).toContain("Rest-of-world group");
});

it("answers each question in the selected country and across the other industries", () => {
  const all = view();
  expect(answer(view({ producer: "AT" }))).toContain("€61.07");
  expect(answer(all)).toContain("€50.14");
  expect(answer(view({ producer: "AT", part: "home" }))).toContain("€13.76");
  const links = { view: "connections" } as const;
  expect(answer(view(links))).toContain("Germany leads in 20 of 27");
  expect(residual(view({ ...links, industry: "C13-15" }))).toContain(
    "20 of 27",
  );
  const ee = { ...links, producer: "EE", industry: "C26" };
  expect(answer(view(ee))).toContain(
    "China leads among named foreign contributors with €11.69",
  );
  expect(answer(view({ ...ee, origin: "FI" }))).toContain("Finland adds €5.43");
  expect(answer(view({ ...links, origin: "CN" }))).toContain("China adds");
  expect(residual(view(ee))).toContain("€8.40");
  const result = across(data, defaults);
  expect(result).toContain("€32.76");
  expect(result).toContain("China · 10 of 27");
  expect(across(data, view(ee).state)).toContain("China · €11.69");
});

it("explains equal rounded amounts and keeps producer and supplier rankings distinct", () => {
  const trace = view({ view: "connections", industry: "C21", origin: "ME" });
  expect(answer(trace)).toContain(
    "5 producers tie for the largest contribution at €0.01",
  );
  expect(residual(trace)).toContain("ranked by value added in Montenegro");
  expect(detail(view({ ...trace.state, producer: "AT" }))).toContain(
    "Rest-of-world group for Austria",
  );
});

it("keeps all 27 producers in the static and interactive breakdowns", () => {
  const pairing = view({ producer: "AT", pin: "ES", cut: "withinEU" });
  expect(detail(pairing)).toContain("Austria output");
  expect(answer(pairing)).toContain("Austria €76.87 / Spain €74.54");
  expect(answer(view({ cut: "direct" }))).toContain("Producer · €25.33");
  expect(weave(pairing)).toContain("Comparison country");
  expect(weave(pairing)).toContain("Output below €5bn");
  expect(weave(view(), true).match(/data-producer=/g)).toHaveLength(27);
  expect(
    weave(view({ part: "home" }), true).match(/class="muted"/g),
  ).toHaveLength(81);
});

it("explains positive contributions that round to zero", () => {
  const s = view({ view: "connections", origin: "ME", producer: "DE" });
  expect(answer(s)).toContain("Montenegro adds less than €0.01");
  expect(ledger(s)).toContain("&lt;€0.01");
  expect(originsTable(s.producer!)).toContain("&lt;€0.01");
});

it("groups producers by named leader and omits the home account in a trace", () => {
  const overview = view({ view: "connections" });
  const table = connectionsTable(overview);
  expect(table.match(/<span>China/g)).toHaveLength(3);
  expect(table).toMatch(/China .*€3.11.*Rest of world .*€15.32/s);
  expect(table).toMatch(/Cyprus.*Greece.*Malta.*Austria/s);
  const trace = connectionsTable(view({ view: "connections", origin: "DE" }));
  expect(trace.match(/data-country=/g)).toHaveLength(26);
  expect(trace).not.toContain('data-country="DE"');
  expect(trace).toContain("Value added in Germany");
});
