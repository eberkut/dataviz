import { expect, it } from "vitest";
import raw from "../../../../data/ports/ports.json";
import { createModel, parseSnapshot } from "./model";
import {
  comparison,
  exampleLabel,
  finding,
  introduction,
  quarters,
  readout,
  register,
  reversal,
  sample,
  summary,
} from "./view";

const { select, years } = createModel(parseSnapshot(raw));

it("keeps the combined share and port average with the selected population", () => {
  expect(introduction(select())).toMatch(
    /EU countries.*2025.*20\.11%.*71 ports/,
  );
  const spain = { country: "ES", year: 2018 };
  const lead = introduction(select(spain));
  expect(lead).toMatch(/Spain.*2018.*23\.54%.*12 ports.*34\.13%/);
  expect(introduction(select({ ...spain, weight: "pooled" }))).toBe(lead);
  expect(introduction(select({ history: true }))).toMatch(
    /20\.45%.*58 ports.*every year/,
  );
  expect(introduction(select({ country: "CY" }))).not.toContain("equal weight");
  expect(introduction(select({ scope: "all" }))).toContain(
    "All reporting countries",
  );
});

it("reports the selected annual sample and the scale of the gap", () => {
  const opening = select();
  expect(sample(opening)).toContain("71 ports");
  expect(finding(opening)).toMatch(/31.*71/);
  expect(finding(select({ split: false }))).toMatch(/overall/i);
  expect(register(opening).match(/<tr>/g)).toHaveLength(71);
  expect(summary(select({ country: "ES" }))).toMatch(/40\.30%.*22\.86%/);
  const single = select({ country: "CY" });
  expect(sample(single)).toMatch(/1 port\b/);
  expect(finding(single)).toContain(single.rows[0].name);
  expect(finding(select({ country: "GR" }))).toMatch(/less than 20/);
});

it("uses the same panel in the history chart, caption and register", () => {
  const panel = select({ history: true, weight: "pooled" });
  expect(sample(panel)).toContain("58 ports");
  expect(finding(panel)).toMatch(/58 ports.*2022.*2024/);
  expect(finding(select({ history: true }))).toBe(finding(panel));
  expect(summary(panel)).toMatch(/16\.73%.*24\.28%/);
  expect(register(panel)).toMatch(
    /2017.*18\.26%.*14\.51%.*2025.*16\.73%.*24\.28%/s,
  );
  expect(finding(select({ history: true, country: "FI" }))).toMatch(
    /never|no year/i,
  );
  expect(finding(select({ history: true, country: "IE" }))).toMatch(
    /every year/i,
  );
});

it("reports repeated crossings as frequencies and coincident crossings once", () => {
  expect(finding(select({ history: true, country: "DK" }))).toMatch(
    /0 of 9.*6 of 9/,
  );
  expect(finding(select({ history: true, country: "RO" }))).toMatch(
    /first.*2021/,
  );
});

it("contrasts both weights in the same year without assuming a majority", () => {
  const spain = select({ country: "ES" });
  const pooled = select({ ...spain.state, weight: "pooled" });
  expect(reversal(spain)).toMatch(
    /Arrivals.*9 of 13.*all 13 ports.*departures/,
  );
  expect(reversal(pooled)).toBe(reversal(spain));
  expect(summary(spain)).toMatch(
    /current.*Average of ports.*40\.30%.*alternative.*All traffic.*24\.00%/,
  );
  expect(summary(pooled)).toMatch(
    /current.*All traffic.*24\.00%.*alternative.*Average of ports.*40\.30%/,
  );
  expect(reversal(select({ country: "ES", floor: 250000 }))).toBe("");
  expect(reversal(select({ country: "PT" }))).toMatch(
    /Departures.*equally.*arrivals/,
  );
  expect(reversal(select({ country: "ES", history: true }))).toMatch(
    /equally.*all 9 ports/,
  );
});

it("gives a way out of empty selections without claiming zero traffic", () => {
  for (const empty of [
    select({ history: true, country: "BE" }),
    select({ country: "CY", floor: 1_000_000 }),
  ]) {
    expect(finding(empty)).toMatch(/minimum|area/i);
    expect(introduction(empty)).toBe("");
    expect(summary(empty)).toBe("");
    expect(reversal(empty)).toBe("");
    expect(register(empty)).toBe("");
  }
});

it("keeps the name, country, empty shares and volumes together", () => {
  const row = select({ port: "ES_2ESALC" }).port!;
  expect(readout(row)).toMatch(/Alicante · ES.*193,420 TEU/);
  const detail = comparison(row);
  expect(detail).toContain("Spain");
  expect(detail).toContain("62,996 of 96,276");
  expect(detail).toContain("18,780 of 97,144");
  expect(comparison({ ...row, name: "<img> & co" })).toContain(
    "&lt;img&gt; &amp; co",
  );
});

it("distinguishes a missing statistical code from a quarter with no traffic", () => {
  const martinique = select({ port: "FR_4MQFDF" }).port!;
  expect(quarters(martinique, years)).toMatch(
    /2017 Q3<\/th><td>—<\/td><td>—<\/td><td>0<\/td>/,
  );
  const haropa = select({ port: "FR_1FR001" }).port!;
  expect(quarters(haropa, years)).toMatch(/2021.*No complete year.*2022 Q1/s);
});

it("counts quarterly leads and ties only with traffic in both directions", () => {
  const port = select({ port: "ES_2ESALC" }).port!;
  expect(quarters(port, years)).toContain("36 of 36");
  expect(
    quarters(
      {
        ...port,
        years: {
          2025: [
            [1, 0, 1, 1],
            [1, 1, 1, 1],
            [0, 0, 1, 1],
            [1, 0, 0, 0],
          ],
        },
      },
      [2025],
    ),
  ).toMatch(/0 of 2.*departure in 1.*Ties: 1/);
  expect(quarters(port, [2000])).toContain("No quarter with traffic");
});

it("keeps small directional leads visible without inventing differences for ties", () => {
  const venice = select({ year: 2017, port: "IT_0ITVCE", floor: 0 }).port!;
  expect(quarters(venice, years)).toMatch(
    /2017 Q1<\/th><td>&lt;0.01%<\/td><td>0.00%/,
  );
  const salerno = select({ year: 2019, port: "IT_0ITSAL", floor: 0 }).port!;
  expect(quarters(salerno, years)).toMatch(
    /2019 Q3<\/th><td>0.0107%<\/td><td>0.0105%/,
  );
  expect(readout({ ...venice, arriving: 2, departing: 2 })).toContain(
    "2.00% arriving · 2.00% departing",
  );
});

it("explains a reversal with the busiest ports only when both support it", () => {
  const spain = select({ country: "ES" });
  expect(finding(spain)).toMatch(
    /Valencia · ES and Algeciras · ES handled 59%.*departure/,
  );
  expect(finding(select({ ...spain.state, weight: "pooled" }))).toBe(
    finding(spain),
  );
  expect(finding(select({ country: "IT" }))).toMatch(/54%.*arrival/);
  expect(finding(select({ country: "DE" }))).not.toContain("handled");
  expect(finding(select({ country: "ES", floor: 250000 }))).not.toContain(
    "handled",
  );
});

it.each([
  [2020, "0.00%", "44,957 of 194,868"],
  [2021, "&lt;0.01%", "50,374 of 212,926"],
] as const)(
  "flags Ravenna as Savona’s closest match in %i",
  (year, share, report) => {
    const { port, peer, example } = select({ year, port: "IT_0ITSVN" });
    expect(exampleLabel(port!, peer!)).toContain(
      "Savona · IT and Ravenna · IT",
    );
    expect(comparison(peer!)).toContain(share + " empty");
    expect(comparison(peer!)).toContain(report);
    expect(example).not.toContain(peer);
  },
);
