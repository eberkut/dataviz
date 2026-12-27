import { z } from "zod";
const positive = z.int().positive();
const device = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+$/),
  name: z.string().regex(/^[a-zA-Z0-9 -]+$/),
  family: z.enum(["lto", "ibm", "hdd", "ssd"]),
  gb: positive,
  rate: positive,
  length: positive.optional(),
  thickness: z.number().positive().optional(),
  tracks: positive.optional(),
  load: positive.optional(),
  position: positive.optional(),
  standby: positive.optional(),
});
const order =
  "lto1 lto2 lto3 lto4 lto5 lto6 lto7 lto8 lto9 lto10la lto10pa ja1 e05 e06 e07 x10 exosm pm1633a pm1643".split(
    " ",
  );
export const snapshot = z.strictObject({
  edition: z.literal("2026-10"),
  hardware: z
    .array(device)
    .length(order.length)
    .refine((rows) =>
      rows.every(
        (d, i) =>
          d.id === order[i] &&
          d.family ===
            (i < 11 ? "lto" : i < 15 ? "ibm" : i < 17 ? "hdd" : "ssd") &&
          (i < 4 || i > 10 || !!(d.length && d.thickness && d.tracks)) &&
          ((i !== 9 && i !== 10) || !!(d.load && d.position)) &&
          (i !== 16 || !!d.standby),
      ),
    ),
  places: z
    .record(
      z.string().regex(/^[A-Z]{2}$/),
      z.array(z.tuple([positive, positive, positive]).nullable()).length(12),
    )
    .refine((p) =>
      ["FR", "GB"].every((code) =>
        p[code]?.every((row) => row && row[0] >= 10000),
      ),
    ),
});
