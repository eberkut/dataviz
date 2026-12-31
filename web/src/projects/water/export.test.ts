import { expect, it } from "vitest";
import raw from "../../../../data/water/water.json";
import { chart } from "./export";
import { parseSnapshot, select } from "./model";
import { defaults, type State } from "./state";

const data = parseSnapshot(raw);
const render = (options: Partial<State>) =>
  chart(
    select(data, { ...defaults, ...options }),
    "https://example.org/?vue=x&bassin=Corse",
    "abcde123456789",
  );

it("shows the balance, all seven uses and the link in the standalone graphic", () => {
  const svg = render({});
  for (const label of [
    "France métropolitaine · Tous les usages · juillet 2020",
    "45,57 L",
    "54,43 L",
    "3 221,30",
    "1 467,84",
    "1 753,46",
    "Canaux",
    "Élevage",
    "Énergie",
    "Industrie",
    "Irrigation",
    "Résidentiel",
    "Tertiaire",
    "France Stratégie",
    "SHA-256 abcde1234567",
    "?vue=x&amp;bassin=Corse",
  ])
    expect(svg).toContain(label);
  expect(render({ basin: "Corse", use: "canaux" })).toContain(">0,00 L<");
});

it("omits a normalized split if the withdrawal is zero or missing", () => {
  const zero = render({ basin: "Seine aval", use: "canaux" });
  expect(zero).toContain("Prélèvement nul");
  expect(zero).not.toContain("0,00 L");
  const missing = render({ basin: "Corse", use: "energie" });
  expect(missing).toContain("Usage non renseigné");
  expect(missing).not.toContain("Prélèvement nul");
});

it("preserves each denominator and distinguishes zero annual totals from no account", () => {
  const view = "almanach";
  const main = render({ view });
  expect(main).toContain("3 221,30 sur 30 792,29 Mm³ · 10,46 %");
  expect(main).toContain("1 467,84 sur 5 019,37 Mm³ · 29,24 %");
  expect(main).toContain("décembre");
  const corsica = render({ view, basin: "Corse", use: "canaux" });
  expect(corsica).toContain("0,10 sur 3,44 Mm³ · 2,91 %");
  expect(corsica).toContain(
    "0,00 sur 0,00 Mm³ · Part indéfinie, total annuel nul",
  );
  expect(render({ view, basin: "Seine aval", use: "canaux" })).toContain(
    "Part indéfinie",
  );
  const absent = render({ view, basin: "Corse", use: "energie" });
  expect(absent).toContain("Usage non renseigné");
  expect(absent).not.toContain("Part indéfinie");
});

it("includes every local profile and reports the eligible and excluded counts", () => {
  const view = "bassins";
  const canals = render({ view, basin: "Corse", use: "canaux" });
  expect(canals).toContain("23 bassins comparables");
  expect(canals).toContain("total annuel nul (17)");
  expect(canals).toContain(">—<");
  expect(canals).toContain(">Seine aval<");
  expect(canals).toContain(">Corse<");
  const energy = render({ view, use: "energie" });
  expect(energy).toContain("16 bassins comparables");
  expect(energy.match(/>Usage non renseigné</g)).toHaveLength(23);
});

it("marks unresolved shares in both seasonal exports", () => {
  for (const view of ["almanach", "bassins"] as const) {
    const svg = render({ view, basin: "Sambre", use: "irrigation" });
    expect(svg).toContain("25,00 % *");
    expect(svg).toContain("indéterminé dans les 40 bassins comparables");
    expect(svg).toContain("L’arrondi des données peut suffire");
    expect(svg).not.toContain("5,77 points");
  }
});

it("keeps rounded litres complementary and flags differences lost to rounding", () => {
  const split = render({ basin: "Dordogne", use: "tertiaire" });
  expect(split).toContain("15,63 L");
  expect(split).toContain("84,37 L");
  expect(
    render({ view: "almanach", basin: "Loire moyenne", use: "energie" }),
  ).toContain("L’arrondi des données peut suffire");
});
