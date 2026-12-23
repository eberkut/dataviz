import { z } from "zod";
import { packs } from "./model";
const cents = z.number().int().positive().nullable();
export const snapshot = z
  .object({
    edition: z.string().min(1),
    retrieved: z.iso.date(),
    sources: z.array(z.unknown()),
    weeks: z.array(z.iso.date()).min(1),
    series: z
      .array(
        z.object({
          key: z.string().regex(/^[a-z0-9-]+$/),
          name: z.string().min(1),
          label: z.string(),
          market: z.enum(["2502", "2503"]),
          values: z.array(z.tuple([cents, cents])),
        }),
      )
      .min(2),
  })
  .refine(
    ({ weeks, series }) =>
      weeks.every(
        (date, i) =>
          new Date(date).getUTCDay() === 4 && (!i || date > weeks[i - 1]!),
      ) &&
      series.every((s) => s.values.length === weeks.length) &&
      new Set(series.map((s) => s.key)).size === series.length &&
      packs.every((pack) => series.some((s) => s.key === "courgette-" + pack)),
  );
export type Data = z.infer<typeof snapshot>;
