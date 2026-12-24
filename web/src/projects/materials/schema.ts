import { z } from "zod";
import { codes, countries, firstYear, type Country } from "./model";

const limit = 1_000_000_000_000;
const tonnes = z.int().max(limit);
const cell = z.strictObject({
  t: tonnes.nonnegative().nullable(),
  flags: z.enum(["", "e", "i", "ei"]),
});
export type Cell = z.infer<typeof cell>;

// Missing terms still contribute their flags, even when the result is unavailable.
function matches(result: Cell, first: Cell, sign: 1 | -1, ...terms: Cell[]) {
  const flags = [...new Set([first, ...terms].map((c) => c.flags).join(""))]
    .sort()
    .join("");
  let t = first.t;
  for (const term of terms)
    t = t === null || term.t === null ? null : t + sign * term.t;
  return t === result.t && flags === result.flags;
}

const product = z
  .strictObject({
    CPA_F: cell,
    CPA_C26: cell,
    CPA_C27: cell,
    CPA_C29: cell,
    TOTAL: cell,
    groups: cell,
    gap: cell.extend({ t: tonnes.min(-limit).nullable() }),
    other: cell,
  })
  .refine(
    (row) =>
      matches(row.groups, row.CPA_C26, 1, row.CPA_C27, row.CPA_C29) &&
      matches(row.gap, row.CPA_F, -1, row.groups) &&
      matches(row.other, row.TOTAL, -1, row.CPA_F, row.groups),
    "Inconsistent product comparison",
  );

const yearKey = z.string().regex(/^\d{4}$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const dataset = z.strictObject({
  schemaVersion: z.literal(1),
  edition: yearKey,
  retrieved: z.iso.date(),
  sha256: z.strictObject({ env_ac_rmefd: hash, env_ac_rme: hash }),
  latestCommonYear: z.int().min(firstYear),
  products: z.record(yearKey, z.record(z.enum(Object.values(codes)), product)),
  countries: z.record(
    yearKey,
    z.record(
      z.enum(Object.keys(countries) as Country[]),
      z.strictObject({ DE: cell, RMC: cell }),
    ),
  ),
});
export type Data = z.infer<typeof dataset>;

function complete(rows: Record<string, Record<string, Cell>>) {
  return Object.values(rows).every((row) =>
    Object.values(row).every((c) => c.t !== null),
  );
}

export function parse(raw: unknown): Data {
  const data = dataset.parse(raw);
  if (data.retrieved > new Date().toISOString().slice(0, 10))
    throw Error("Future materials retrieval date");
  const retrieved = Number(data.retrieved.slice(0, 4));
  // Integer year keys enumerate in ascending order. The tables can end in different years.
  for (const table of [data.products, data.countries]) {
    if (
      !Object.keys(table).every(
        (year, i) => +year === firstYear + i && +year <= retrieved,
      )
    )
      throw Error("Unexpected materials calendar");
  }
  const latest = Object.keys(data.products).findLast(
    (year) =>
      data.countries[year] &&
      complete(data.products[year]) &&
      complete(data.countries[year]),
  );
  if (latest !== data.edition || latest !== String(data.latestCommonYear))
    throw Error("Incorrect latest common year");
  return data;
}
