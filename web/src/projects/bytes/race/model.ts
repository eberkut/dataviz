import type { Data } from "../types";

export const minFile = 1000,
  maxFile = 1_000_000,
  maxLink = 1_000_000,
  divisions = 10_000;
export const disks = ["ready", "standby"] as const;
export const cartridges = ["lto10la", "lto10pa"] as const;
export const starts = [
  "load-position",
  "position",
  "load",
  "positioned",
] as const;
export interface Selection {
  mb: number;
  mbps: number | "uncapped";
  disk: (typeof disks)[number];
  cartridge: (typeof cartridges)[number];
  tape: (typeof starts)[number];
  clock: "first" | number;
}
export const opening: Selection = {
  mb: 100_000,
  mbps: 10_000,
  disk: "ready",
  cartridge: "lto10la",
  tape: "load-position",
  clock: "first",
};

export function parameters(state: Selection) {
  const params = new URLSearchParams();
  for (const key of Object.keys(opening) as (keyof Selection)[])
    params.set(key, String(state[key]));
  return params;
}

export function selection(params: URLSearchParams): Selection {
  const valid = parameters(opening);
  for (const [key, value] of params) {
    if (!valid.has(key) || params.getAll(key).length !== 1)
      throw new Error("Unexpected race parameter");
    valid.set(key, value);
  }
  function integer(key: string, min: number, max: number) {
    const raw = valid.get(key)!,
      n = Number(raw);
    if (!/^(0|[1-9]\d*)$/.test(raw) || n < min || n > max)
      throw new Error("Invalid race value");
    return n;
  }
  function choice<T extends string>(key: string, values: readonly T[]) {
    const value = valid.get(key) as T;
    if (!values.includes(value)) throw new Error("Unknown starting state");
    return value;
  }
  return {
    mb: integer("mb", minFile, maxFile),
    mbps:
      valid.get("mbps") === "uncapped"
        ? "uncapped"
        : integer("mbps", 1, maxLink),
    disk: choice("disk", disks),
    cartridge: choice("cartridge", cartridges),
    tape: choice("tape", starts),
    clock:
      valid.get("clock") === "first" ? "first" : integer("clock", 0, divisions),
  };
}

export function devices(data: Data, cartridge: Selection["cartridge"]) {
  const disk = data.hardware.find((d) => d.id === "exosm")!;
  const tape = data.hardware.find((d) => d.id === cartridge)!;
  const waits = {
    "load-position": tape.load! + tape.position!,
    position: tape.position!,
    load: tape.load!,
    positioned: 0,
  };
  return { disk, tape, waits };
}

export function race(data: Data, state: Selection) {
  const { disk, tape, waits } = devices(data, state.cartridge);
  const { mb, mbps, clock } = state;
  const cap = mbps === "uncapped" ? Infinity : mbps / 8;
  function source(name: string, rate: number, wait: number) {
    const speed = Math.min(cap, rate);
    return {
      name,
      speed,
      wait,
      finish: wait + mb / speed,
      limit: cap < rate ? "Link" : cap === rate ? "Link + drive" : "Drive",
    };
  }
  const h = source(
    "Disk",
    disk.rate,
    state.disk === "ready" ? 0 : disk.standby!,
  );
  const t = source("Tape", tape.rate, waits[state.tape]);
  const delay = t.wait - h.wait;
  // Compare without dividing. For these specifications and bounds, all products
  // are safe integers, including at the file size where the times agree.
  const H = 8 * h.speed,
    T = 8 * t.speed;
  const delta = 8 * mb * (T - H) - delay * H * T;
  const gap = Math.abs(delta) / (H * T);
  const first = Math.min(h.finish, t.finish),
    last = Math.max(h.finish, t.finish);
  const now = clock === "first" ? first : (clock / divisions) * last;
  const rows = [h, t].map((row) => {
    const full = now >= row.finish || (delta === 0 && now === first);
    const sent = full ? mb : Math.max(0, (now - row.wait) * row.speed);
    return {
      ...row,
      sent,
      status: full ? "Finished" : now < row.wait ? "Waiting" : "Reading",
    };
  });
  const cross = delay > 0 && T > H ? (delay * H * T) / (8 * (T - H)) : null;
  const crossing =
    cross === null
      ? null
      : {
          mb: cross,
          seconds: h.wait + cross / h.speed,
          beyondDisk: cross > disk.gb * 1000,
        };
  // The tape has the higher rated speed. Between the two device limits only
  // tape is link-limited. Beyond both, increasing the link has no effect.
  const D = disk.rate * 8,
    L = tape.rate * 8;
  const fullMargin = 8 * mb * (L - D) - delay * D * L;
  const tieMbps =
    delay >= 0 && fullMargin > 0 ? (8 * mb * D) / (8 * mb - delay * D) : null;
  return {
    state,
    rows,
    first,
    last,
    now,
    crossing,
    delay,
    gap,
    near: delta !== 0 && gap < 0.1,
    winner: delta === 0 ? "Tie" : delta > 0 ? "Tape" : "Disk",
    tieMbps,
    fullMargin,
    tapeMbps: L,
  };
}
export type Result = ReturnType<typeof race>;

export function number(n: number, digits = 2) {
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}
export function size(mb: number) {
  return mb === maxFile ? "1 TB" : number(mb / 1000, 3) + " GB";
}
export function time(seconds: number, near = false) {
  return number(seconds, near ? 6 : 2) + " s";
}
export function delivered(sent: number, mb: number) {
  if (sent < mb && Math.round(sent) === mb) return "Under " + size(mb);
  if (sent > 0 && sent < 0.5) return "Under 1 MB";
  return size(sent);
}

export function describe(r: Result) {
  const {
    winner,
    delay,
    rows: [h, t],
    near,
    gap,
    crossing: c,
    state: { mb },
    tieMbps,
    fullMargin,
  } = r;
  const title =
    winner === "Tie"
      ? "Both finish together."
      : near
        ? "Near tie."
        : winner + " wins by " + time(gap) + ".";
  const reason = near
    ? `${winner} leads by ${gap < 1e-6 ? "under 0.001" : number(gap * 1000, 3)} ms in the model. Real waits vary.`
    : delay < 0
      ? `Tape starts ${-delay} s earlier and ${h.speed === t.speed ? "keeps that lead." : "also reads faster."}`
      : delay === 0
        ? h.speed === t.speed
          ? "Both start together at the same rate."
          : "Tape leads from the first byte."
        : h.speed === t.speed
          ? `The link holds both to ${number(t.speed, 3)} MB/s. Disk keeps its ${delay} s lead.`
          : winner === "Tie"
            ? `Tape catches up at the last byte, ${time(r.first)} in.`
            : winner === "Tape"
              ? `Tape erases a ${delay} s delay after ${size(c!.mb)}.`
              : `The file ends before tape can erase a ${delay} s delay.`;
  const crossing = c
    ? `${Number.isInteger(c.mb) ? "At" : "At about"} ${size(c.mb)} and ${time(c.seconds)}.` +
      (c.beyondDisk
        ? " That exceeds the disk’s capacity."
        : c.mb > maxFile
          ? " That exceeds the 1 TB selector."
          : c.mb < minFile
            ? " That is below the 1 GB selector."
            : "")
    : delay === 0
      ? h.speed === t.speed
        ? "They tie at every file size."
        : "Only at the start."
      : delay < 0
        ? "Tape starts earlier and never loses its lead."
        : "No crossing. Both read at the same rate.";
  const target =
    c && c.mb >= minFile && c.mb <= maxFile ? Math.ceil(c.mb) : null;
  const minMbps = tieMbps === null ? null : Math.floor(tieMbps) + 1;
  const speed =
    delay < 0
      ? "Tape wins at any link speed."
      : fullMargin < 0
        ? "Even an uncapped link cannot put tape ahead for this file."
        : fullMargin === 0
          ? `At ${number(r.tapeMbps)} Mbps or above they tie. Disk wins below that.`
          : delay === 0
            ? `They tie up to ${number(tieMbps!)} Mbps. Above that, tape wins.`
            : `At ${size(mb)}, they draw level at ${number(tieMbps!, 5)} Mbps. The first whole Mbps where tape wins is ${number(minMbps!)}.`;
  return { title, reason, crossing, target, minMbps, speed };
}
