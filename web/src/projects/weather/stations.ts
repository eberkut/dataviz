import { basePath } from "../../lib/base";

export interface Site {
  id: string;
  station: string;
  name: string;
  latitude: number;
  longitude: number;
  altitude: number;
  start: string;
  end: string;
  file: string;
  bytes: number;
  sha256: string;
  sourceSha256: string;
}

export function siteLabel(site: Site) {
  return site.id === site.station
    ? site.name
    : `${site.name} (${site.start.slice(0, 4)}–${site.end.slice(0, 4)})`;
}

export const gridSize = 7305 * 90;

export function validateGrid(bytes: Uint8Array): Uint8Array {
  if (bytes.length !== gridSize || bytes.some((value) => value > 4))
    throw Error("Invalid rainfall grid");
  return bytes;
}

// Neither a Content-Length header nor a gzip trailer protects against excess data.
async function readExact(stream: ReadableStream<Uint8Array>, length: number) {
  const bytes = new Uint8Array(length);
  let offset = 0;
  const reader = stream.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > length) {
      await reader.cancel();
      throw Error("Oversized station file");
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== length) throw Error("Incomplete station file");
  return bytes;
}

export function validateSite(site: Site) {
  if (
    !/^\d{8}(-\d{4}(?:\d{4})?)?$/.test(site.id) ||
    site.station !== site.id.slice(0, 8) ||
    typeof site.name !== "string" ||
    !site.name.trim() ||
    !Number.isSafeInteger(site.altitude) ||
    !Number.isFinite(site.latitude) ||
    Math.abs(site.latitude) > 90 ||
    !Number.isFinite(site.longitude) ||
    Math.abs(site.longitude) > 180 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(site.start) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(site.end) ||
    site.start > site.end ||
    !/^[a-f0-9]{64}$/.test(site.sha256) ||
    site.file !== `${site.id}.${site.sha256}.bin` ||
    !Number.isSafeInteger(site.bytes) ||
    site.bytes < 1 ||
    site.bytes >= 150_000
  )
    throw Error("Invalid station metadata");
}

export async function loadSite(
  site: Site,
  signal: AbortSignal,
): Promise<Uint8Array> {
  validateSite(site);
  const url = basePath + "stations/" + site.file;
  const response = await fetch(url, {
    signal,
    mode: "same-origin",
    redirect: "error",
  });
  if (!response.ok || !response.body) throw Error("Missing station file");
  const compressed = await readExact(response.body, site.bytes);
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", compressed),
  );
  const hex = Array.from(digest, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (hex !== site.sha256) throw Error("Station digest mismatch");

  signal.throwIfAborted();
  const stream = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"), { signal });
  return validateGrid(await readExact(stream, gridSize));
}
