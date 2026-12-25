import { z } from "zod";
import {
  categoryCodes,
  codes,
  countries,
  firstYear,
  type Country,
} from "./model";

const limit = 1_000_000_000_000;
const tonnes = z.int().max(limit);
const cell = z.strictObject({
  t: tonnes.nonnegative().nullable(),
  flags: z.enum(["", "e", "i", "ei"]),
});
export type Cell = z.infer<typeof cell>;

// Eurostat rounds each published observation to a tonne independently. The
// discrepancy cannot exceed half a tonne per part plus half for the total.
function reconciles(total: Cell, parts: Cell[]) {
  if (total.t === null) return true;
  let sum = 0;
  for (const part of parts) {
    if (part.t === null) return true;
    sum += part.t;
  }
  return Math.abs(total.t - sum) <= (parts.length + 1) / 2;
}

const fields = [...categoryCodes, "TOTAL"] as const;
const signed = cell.extend({ t: tonnes.min(-limit).nullable() });
const product = z.record(z.enum(fields), signed).refine(
  (row) =>
    (row.TOTAL.t === null || row.TOTAL.t >= 0) &&
    reconciles(
      row.TOTAL,
      categoryCodes.map((code) => row[code]),
    ),
  "Inconsistent product total",
);
const ores = Object.values(codes).filter((code) => code !== codes.all);
const products = z.record(z.enum(Object.values(codes)), product).refine(
  (rows) =>
    fields.every((field) =>
      reconciles(
        rows.MF2[field],
        ores.map((code) => rows[code][field]),
      ),
    ),
  "Inconsistent metal ore total",
);

const yearKey = z.string().regex(/^\d{4}$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const dataset = z.strictObject({
  schemaVersion: z.literal(2),
  edition: yearKey,
  retrieved: z.iso.date(),
  sha256: z.strictObject({ env_ac_rmefd: hash, env_ac_rme: hash }),
  latestCommonYear: z.int().min(firstYear),
  products: z.record(yearKey, products),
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

export function parseSnapshot(raw: unknown): Data {
  const {
    schemaVersion,
    edition,
    retrieved,
    sha256,
    latestCommonYear: declaredYear,
    products,
    countries,
  } = dataset.parse(raw);
  const retrievalYear = Number(retrieved.slice(0, 4));
  // Integer year keys enumerate in ascending order. The tables can end in different years.
  for (const table of [products, countries]) {
    if (
      !Object.keys(table).every(
        (year, i) => +year === firstYear + i && +year <= retrievalYear,
      )
    )
      throw Error("Unexpected materials calendar");
  }
  for (const [year, rows] of Object.entries(products)) {
    if (
      countries[year] &&
      !reconciles(
        rows.MF2.TOTAL,
        Object.values(countries[year]).map((row) => row.RMC),
      )
    )
      throw Error("Inconsistent national footprints");
  }
  const latest = Object.keys(products).findLast(
    (year) =>
      countries[year] && complete(products[year]) && complete(countries[year]),
  );
  const latestCommonYear = Number(latest);
  if (latest !== edition || latestCommonYear !== declaredYear)
    throw Error("Incorrect latest common year");
  return {
    schemaVersion,
    edition,
    retrieved,
    sha256,
    latestCommonYear,
    products,
    countries,
  };
}

// Only the build can rely on the system clock to check the retrieval date.
export function parse(raw: unknown): Data {
  const data = parseSnapshot(raw);
  if (data.retrieved > new Date().toISOString().slice(0, 10))
    throw Error("Future materials retrieval date");
  return data;
}
