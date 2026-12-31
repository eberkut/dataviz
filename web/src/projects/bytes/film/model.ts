import type { Data, Device } from "../types";

// Fujifilm LTO media catalogue, p. 2. Common across the comparable media.
export const widthMm = 12.65;
export const shell = "102 × 105.4 × 21.5 mm";
export const examples = [
  ["Longer tape", "lto10la", "lto10pa"],
  ["More tracks", "lto9", "lto10la"],
  ["Thinner tape, same length", "lto5", "lto6"],
] as const;

export type Tape = Device & {
  length: number;
  thickness: number;
  tracks: number;
};
export function tapes(data: Data) {
  return data.hardware.filter(
    (item): item is Tape =>
      item.family === "lto" &&
      item.length !== undefined &&
      item.thickness !== undefined &&
      item.tracks !== undefined,
  );
}

export function normalize(params: URLSearchParams, data: Data) {
  const available = tapes(data);
  const result = new URLSearchParams();
  if (params.size && params.size !== 2)
    throw new Error("Choose two cartridges.");
  for (const [key, fallback] of [
    ["first", examples[0][1]],
    ["second", examples[0][2]],
  ]) {
    const id = params.size ? params.get(key) : fallback;
    if (!id || !available.some((tape) => tape.id === id))
      throw new Error("Unknown tape comparison.");
    result.set(key, id);
  }
  return result;
}

export const number = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
}).format;
export function volume(tape: Tape) {
  return (tape.length * widthMm * tape.thickness) / 1000;
}

function clock(seconds: number) {
  const n = Math.round(Math.abs(seconds));
  const hours = Math.floor(n / 3600);
  const minutes = Math.floor(n / 60) % 60;
  return [
    hours && hours + " h",
    minutes && minutes + " min",
    n % 60 && (n % 60) + " s",
  ]
    .filter(Boolean)
    .join(" ");
}

export function compare(first: Tape, second: Tape) {
  const same = first.id === second.id;
  const length = second.length - first.length;
  const thickness = second.thickness - first.thickness;
  const capacity = (second.gb - first.gb) / 1000;
  const seconds =
    (second.gb * 1000) / second.rate - (first.gb * 1000) / first.rate;

  const title =
    first.id === examples[0][1] && second.id === examples[0][2]
      ? "How do you fit another ten terabytes inside?"
      : same
        ? "What fits inside this cartridge?"
        : length === 0
          ? "Same length. Why does one tape hold more?"
          : "What changes inside the cartridge?";

  const edge =
    thickness === 0
      ? "the same thickness"
      : `${number(Math.abs(thickness))} µm ${thickness > 0 ? "thicker" : "thinner"}`;
  const strip =
    length === 0
      ? "the same length"
      : `${number(Math.abs(length))} m ${length > 0 ? "longer" : "shorter"}`;
  const summary = same
    ? `Both selections show ${first.name}.`
    : `Compared with ${first.name}, ${second.name} tape is ${edge} and ${strip}. It holds ${number(Math.abs(capacity))} TB ${capacity > 0 ? "more" : "less"}.`;
  const density = same
    ? "Choose another cartridge to compare the recording tracks."
    : first.tracks === second.tracks
      ? "The track count stays the same. Each track extends farther on the longer tape."
      : length === 0
        ? "More tracks fit across the same width, even though the length stays fixed."
        : "Both the length and the number of tracks change.";
  const rates =
    first.rate === second.rate
      ? `${first.rate} MB/s`
      : `${second.rate} and ${first.rate} MB/s respectively`;
  const read = same
    ? `A full read takes ${clock((first.gb * 1000) / first.rate)} at ${rates}.`
    : `${second.name} takes ${clock(seconds)} ${seconds > 0 ? "longer" : "less time"} to read than ${first.name} at ${rates}.`;
  const estimate =
    length === 0
      ? ""
      : `At ${first.name}’s capacity per metre, ${second.name} would hold about ${number((first.gb * second.length) / first.length / 1000)} TB. It holds ${number(second.gb / 1000)} TB.`;
  return {
    first,
    second,
    title,
    summary,
    density,
    rates,
    seconds,
    read,
    estimate,
  };
}
export type Comparison = ReturnType<typeof compare>;
