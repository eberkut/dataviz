import { z } from "zod";
import raw from "../../../.prepared/waiting.json";

const count = z.int().nonnegative();
const step = z.int().min(1).max(100);
const cohort = z.array(z.array(step).min(1)).length(500);
const cell = z.tuple([
  count,
  count,
  count,
  count,
  z.number(),
  z.number(),
  count,
]);
const attempt = z.tuple([
  z.number().positive(),
  z.union([z.literal(0), z.literal(1)]),
]);

export const data = z
  .strictObject({
    edition: z.literal("2026-12"),
    rewind: z.strictObject({ mini: cohort, openHands: cohort }),
    race: z.strictObject({
      rows: count,
      groups: count,
      tasks: count,
      pairs: count,
      passes: count,
      byDelay: z.array(count).length(31),
      ever: count,
      cases: z
        .array(
          z.strictObject({
            task: z.string().regex(/^[a-z0-9-]+$/),
            agent: z.literal("codex"),
            model: z.literal("gpt-5.2@openai"),
            attempts: z.array(attempt).length(5),
          }),
        )
        .length(10),
    }),
    grid: z.array(z.array(cell).length(45)).length(31),
  })
  .parse(raw);

export const editionLabel = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(data.edition + "-01"));

export type RewindData = typeof data.rewind;
export type RaceData = typeof data.race;
export type GridData = typeof data.grid;
