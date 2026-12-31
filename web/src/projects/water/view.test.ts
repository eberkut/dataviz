import { expect, it } from "vitest";
import raw from "../../../../data/water/water.json";
import { parseSnapshot, shareComparison, select } from "./model";
import { defaults, type State } from "./state";
import { answer, monthly } from "./view";

const data = parseSnapshot(raw);
const lookup = (changes: Partial<State>) =>
  select(data, { ...defaults, ...changes });
const almanach = (month: number) => answer(lookup({ view: "almanach", month }));

it("shows the July balance and changes the 100-litre split with the use", () => {
  const opening = answer(lookup({}));
  for (const value of [
    "3 221,30",
    "1 467,84",
    "1 753,46",
    "45,57",
    "86,89",
    "4,04",
  ])
    expect(opening).toContain(value);
  expect(opening.match(/data-use=/g)).toHaveLength(8);
  const energy = answer(lookup({ use: "energie" }));
  expect(energy).toContain("811,71");
  expect(energy).toContain('data-use="energie" aria-pressed="true"');
});

it("distinguishes zero consumption, zero withdrawal and missing data", () => {
  const canals = lookup({ basin: "Corse", use: "canaux" });
  expect(answer(canals)).toContain("0,00 L");
  expect(monthly(canals)).toContain("2,91 %");
  expect(monthly(canals)).toContain("Part indéfinie, total annuel nul");
  const empty = lookup({ basin: "Seine aval", use: "canaux" });
  expect(answer(empty)).not.toContain("<svg");
  expect(monthly(empty)).toContain("<td>0,00</td>");
  const absent = lookup({ basin: "Corse", use: "energie" });
  expect(answer(absent)).toContain("Usage non renseigné");
  expect(monthly(absent).match(/Usage non renseigné/g)).toHaveLength(12);
  expect(answer(lookup({ ...absent.state, view: "almanach" }))).toContain(
    "Usage non renseigné",
  );
});

it("pairs annual shares with the respective volumes and marks the selected month", () => {
  const july = almanach(7);
  for (const value of [
    "10,46 %",
    "30 792,29",
    "29,24 %",
    "5 019,37",
    "40 sur 40",
  ])
    expect(july).toContain(value);
  expect(july).toContain("24 bassins sur 40");
  expect(july.match(/data-month="[0-9]+" aria-pressed/g)).toHaveLength(12);
  expect(monthly(lookup({}))).toContain(
    'aria-current="true"><th scope="row">juillet',
  );
  const canals = answer(
    lookup({ view: "almanach", basin: "Corse", use: "canaux" }),
  );
  expect(canals).toContain("23 sur 23");
  expect(canals.match(/<circle /g)).toHaveLength(1);
});

it("links to the smaller group on either side of the comparison", () => {
  expect(almanach(2)).toContain("aucun bassin comparable");
  expect(almanach(1)).toContain('data-basin="Meuse"');
  expect(
    answer(lookup({ basin: "Charente", month: 8, view: "almanach" })),
  ).toContain("les prélèvements (écart de 0,88 point)");
  expect(almanach(8)).toContain('data-basin="Charente"');
  expect(almanach(5)).not.toContain("data-basin=");
  expect(almanach(7)).toContain('data-month="8" data-basin="Charente"');
  expect(
    answer(lookup({ basin: "Charente", month: 8, view: "almanach" })),
  ).toContain("39 autres");
});

it("keeps all 40 basins selectable even when one or both series are absent", () => {
  const view = "bassins";
  const energy = answer(lookup({ view, basin: "Corse", use: "energie" }));
  expect(energy.match(/data-basin=/g)).toHaveLength(40);
  expect(energy).toContain('data-basin="Corse" aria-pressed="true"');
  const [table, cards] = energy.split("</table>");
  for (const section of [table, cards])
    expect(section.match(/Usage non renseigné/g)).toHaveLength(23);
  const canals = answer(lookup({ view, use: "canaux" }));
  expect(canals).toContain("2,91 %");
  expect(canals).toContain("Part indéfinie, total annuel nul");
});

it("distinguishes a small difference from an exact tie and links back to France", () => {
  const view = "almanach";
  const local = answer(
    lookup({ basin: "Loire moyenne", use: "energie", view }),
  );
  expect(local).toContain("L’arrondi des données peut suffire");
  expect(local).toContain('data-basin=""');
  expect(
    answer(lookup({ basin: "Seine aval", use: "canaux", view })),
  ).not.toContain("<svg");
  const row = lookup({ view }).current;
  row.consumptionShare = row.withdrawalShare! + 0.00001;
  expect(shareComparison(row)).toContain("supérieure");
  row.comparison = "lower";
  row.consumptionShare = row.withdrawalShare! - 0.00001;
  expect(shareComparison(row)).toContain("inférieure");
  row.comparison = "equal";
  expect(shareComparison(row)).toContain("même part");
});

it("qualifies Sambre irrigation in the verdict, monthly table and atlas", () => {
  const selection = lookup({
    basin: "Sambre",
    use: "irrigation",
    view: "almanach",
  });
  const html = answer(selection);
  expect(html).toContain("Indéterminé dans les 40 bassins");
  expect(html).toContain("30 000 m³ sur 120 000 m³");
  expect(html).toContain("juil.<b>—</b><span>(40)</span>");
  expect(html).toContain("janv.<b>0</b><span>(8)</span>");
  expect(html).not.toContain("Parts égales dans les données publiées");
  expect(monthly(selection)).toContain(
    "25,00 % · Écart explicable par l’arrondi",
  );
  expect(answer(lookup({ ...selection.state, view: "bassins" }))).toContain(
    "Sens de l’écart incertain",
  );
});

it("distinguishes small amounts from the rounded endpoints", () => {
  const panel = lookup({});
  for (const [litres, wording] of [
    [0, "Après arrondi, la consommation estimée est nulle"],
    [0.2, "moins d’un litre"],
    [1.1, "environ 1 litre<"],
    [99.9, "plus de 99 litres"],
  ] as const) {
    panel.current.litres = litres;
    expect(answer(panel)).toContain(wording);
  }
  expect(answer(lookup({ use: "irrigation", basin: "Sambre" }))).toContain(
    "30 000</strong>",
  );
});

it("does not infer full consumption from equal rounded volumes in the Sambre", () => {
  const june = lookup({ basin: "Sambre", use: "irrigation", month: 6 });
  expect(june.current).toMatchObject({ withdrawn: 0.03, consumed: 0.03 });
  expect(answer(june)).toContain(
    "Après arrondi, les volumes prélevé et consommé sont identiques.",
  );
});

it("switches units without pluralising a single million", () => {
  const local = { basin: "Sambre", use: "residentiel" };
  expect(answer(lookup(local))).toContain(
    '1,11</strong> <span class="unit">million de m³',
  );
  expect(answer(lookup({ ...local, view: "almanach" }))).toContain(
    "0,19 sur 1,56 million de m³",
  );
});

it("keeps published ties out of the uncertainty key", () => {
  const tied = structuredClone(data);
  for (const account of Object.values(tied.basins)) account[0]!.fill([10, 5]);
  const html = answer(
    select(tied, { ...defaults, view: "almanach", use: "canaux" }),
  );
  expect(html).toContain("Parts égales dans les données publiées&nbsp;: 40");
  expect(html).not.toContain("Entre parenthèses");
});
