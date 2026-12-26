import { expect, it } from "vitest";
import { defaults, parameters, parseState, type State } from "./state";

const read = (query: string) => parseState(new URLSearchParams(query));

it("pins the opening year and industry in shared links", () => {
  expect(read("")).toEqual(defaults);
  expect(parameters(defaults).toString()).toBe("year=2024&industry=C29");
});

it("retains producer and highlights across views and sorts", () => {
  const account: State = {
    pin: "FR",
    order: "abroad",
    cut: "withinEU",
    year: "2023",
    industry: "C10-12",
    producer: "EL",
    part: "eu",
    origin: "CN",
    view: "connections",
    sort: "origin",
    desc: true,
  };
  for (const state of [
    account,
    { ...account, view: "fold" as const },
    { ...defaults, desc: true },
    { ...defaults, sort: "tax" as const },
  ])
    expect(parseState(parameters(state))).toEqual(state);
});

it("ignores invalid options and refuses domestic and residual foreign rankings", () => {
  expect(
    read(
      "year=2020&industry=constructor&producer=UK&part=tax&view=map&origin=WRL_REST&sort=va&desc=1",
    ),
  ).toEqual(defaults);
  expect(read("producer=AT&origin=AT&sort=origin&desc=1")).toEqual({
    ...defaults,
    producer: "AT",
  });
  expect(read("sort=origin&desc=1")).toEqual(defaults);
  expect(
    read("producer=ES&origin=UK&view=connections&sort=home&desc=0"),
  ).toEqual({
    ...defaults,
    producer: "ES",
    origin: "UK",
    view: "connections",
    sort: "home",
  });
});

it("restores a Fold comparison independently of the ledger and accepts legacy Chords links", () => {
  expect(read("view=chords&producer=ES&part=home")).toEqual({
    ...defaults,
    producer: "ES",
    part: "home",
  });
  expect(read("producer=AT&pin=AT&order=tax&cut=eu")).toEqual({
    ...defaults,
    producer: "AT",
  });
  expect(read("pin=UK&order=constructor&cut=toString")).toEqual(defaults);
  const mean = {
    ...defaults,
    pin: "ES",
    cut: "direct" as const,
    order: "country" as const,
    sort: "tax" as const,
    desc: true,
  };
  expect(parseState(parameters(mean))).toEqual(mean);
});
