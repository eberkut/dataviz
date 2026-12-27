import type { Data, Device } from "../types";

export const families = {
  lto: [
    "LTO tape",
    "Native tape rates, including a full-height LTO-8 drive. LTO-10 LA and PA use the same drive generation.",
  ],
  ibm: [
    "IBM 3592 tape",
    "Native tape capacities and transfer rates for IBM 3592 drives.",
  ],
  hdd: [
    "Seagate HDD",
    "The outer tracks of Seagate Exos SATA disks are faster than the inner tracks. A whole disk takes longer in practice.",
  ],
  ssd: [
    "Samsung SSD",
    "Samsung SAS drives use maximum sequential read rates. Workload and interface affect actual speed.",
  ],
};
export const modes = { time: "Time", job: "Job size", full: "Full read" };
export type Mode = keyof typeof modes;
export interface Selection {
  family: Device["family"];
  mode: Mode;
  minutes: number;
  gb: number;
  pair: string[];
}
export const opening: Selection = {
  family: "lto",
  mode: "time",
  minutes: 60,
  gb: 400,
  pair: [],
};

export function encode({ family, mode, minutes, gb, pair }: Selection) {
  const params = new URLSearchParams({ family, mode });
  if (mode === "time") params.set("minutes", String(minutes));
  if (mode === "job") params.set("gb", String(gb));
  if (pair.length) {
    params.set("first", pair[0]);
    params.set("second", pair[1]);
  }
  return params;
}

export function parse(params: URLSearchParams, data: Data): Selection {
  const family = (params.get("family") ??
    opening.family) as Selection["family"];
  const mode = (params.get("mode") ?? opening.mode) as Mode;
  if (!Object.hasOwn(families, family) || !Object.hasOwn(modes, mode))
    throw Error("Unknown device family or question");
  function limit(key: "minutes" | "gb", max: number) {
    const value = params.get(key);
    if (value === null) return opening[key];
    if (!/^[1-9]\d*$/.test(value) || Number(value) > max)
      throw Error("Invalid read limit");
    return Number(value);
  }
  const pair: string[] = [];
  if (params.has("first") || params.has("second")) {
    for (const key of ["first", "second"]) {
      const id = params.get(key);
      if (
        family !== "lto" ||
        mode !== "full" ||
        !id ||
        !data.hardware.some(
          (d) => d.id === id && d.family === family && d.tracks !== undefined,
        )
      )
        throw Error("Invalid cartridge selection");
      pair.push(id);
    }
  }
  const selection = {
    family,
    mode,
    minutes: limit("minutes", 1920),
    gb: limit("gb", 400),
    pair,
  };
  const allowed = encode(selection);
  for (const key of params.keys())
    if (!allowed.has(key) || params.getAll(key).length !== 1)
      throw Error("Incompatible read settings");
  return selection;
}

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const seconds = (s: number) => number.format(s) + " s";
export const capacity = (gb: number) =>
  gb >= 1000 ? number.format(gb / 1000) + " TB" : number.format(gb) + " GB";
const percent = (n: number) => (n < 0.01 ? "<0.01%" : number.format(n) + "%");
export const duration = (minutes: number) =>
  minutes % 60 ? minutes + " min" : minutes / 60 + " h";

export function compare(selection: Selection, data: Data) {
  const { family, mode, minutes, gb, pair } = selection;
  const full = mode === "full",
    job = mode === "job";
  const title = full
    ? "How long to read the whole device?"
    : job
      ? `How long to read ${gb} GB?`
      : `How much can you read in ${minutes === 60 ? "one hour" : duration(minutes)}?`;
  const rows = data.hardware
    .filter((d) => d.family === family)
    .map((device) => {
      const fullSeconds = (device.gb * 1000) / device.rate;
      const base = {
        ...device,
        fullSeconds,
        selected: pair.includes(device.id),
      };
      if (job && gb > device.gb) return { ...base, result: null };
      const read = full
        ? device.gb
        : job
          ? gb
          : Math.min(device.gb, (minutes * 60 * device.rate) / 1000);
      const seconds = (read * 1000) / device.rate;
      const share = (100 * read) / device.gb;
      return {
        ...base,
        result: {
          read,
          seconds,
          share,
          left: job ? seconds : read,
          right: full ? seconds : share,
        },
      };
    });
  const elapsed = (s: number) =>
    family === "ibm" ? seconds(s) : number.format(s / 3600) + " h";
  const left = {
    label: job ? "Read time" : full ? "Capacity" : "Data read",
    max: Math.max(...rows.map((r) => r.result?.left ?? 0)),
    format: job ? seconds : capacity,
  };
  const right = {
    label: full ? "Read time" : "Share read",
    max: full ? Math.max(...rows.map((r) => r.fullSeconds)) : 100,
    format: full ? elapsed : percent,
  };
  const first = rows[family === "lto" ? 2 : 0],
    last = rows.at(-1)!;
  function summary() {
    if (pair.length)
      return [...new Set(pair)]
        .map((id) => {
          const r = rows.find((row) => row.id === id)!;
          return `${r.name} takes ${seconds(r.fullSeconds)} to read in full.`;
        })
        .join(" ");
    if (mode === "time")
      return [first, last]
        .map(
          (r) =>
            `${r.name} reads ${capacity(r.result!.read)} (${percent(r.result!.share)}).`,
        )
        .join(" ");
    if (job)
      return [first, last]
        .map((r) =>
          r.result
            ? `${r.name} takes ${seconds(r.result.seconds)}.`
            : `${gb} GB won’t fit on ${r.name}.`,
        )
        .join(" ");
    if (family === "ibm") {
      const previous = rows.at(-2)!;
      return `Full reads get shorter from ${first.name} to ${previous.name}, then rise from ${seconds(previous.fullSeconds)} to ${seconds(last.fullSeconds)} on ${last.name}.`;
    }
    return `${last.name} holds ${number.format(last.gb / first.gb)}× as much as ${first.name}. It reads ${number.format(last.rate / first.rate)}× as fast, so a full read takes ${number.format(last.fullSeconds / first.fullSeconds)}× as long.`;
  }
  return { title, summary: summary(), rows, left, right, mode, family };
}
export type Comparison = ReturnType<typeof compare>;
