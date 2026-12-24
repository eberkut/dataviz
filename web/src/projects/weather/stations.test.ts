import fixture from "../../../../tests/fixtures/weather/manifest.json";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import { loadSite, siteLabel, validateGrid } from "./stations";

const { sites } = fixture;
const signal = new AbortController().signal;
const station = sites[0];
function payload(bytes: Uint8Array<ArrayBuffer>) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(bytes)));
}

afterEach(() => vi.unstubAllGlobals());

it("distinguishes dated sites that share a station number", () => {
  expect(siteLabel(station)).toBe("Lanvéoc");
  expect(
    sites.filter((site) => site.station === "29075001").map(siteLabel),
  ).toEqual(["Brest–Guipavas (2006–2016)", "Brest–Guipavas (2016–2025)"]);
});

it.each(sites)(
  "verifies and decompresses $id against the offline grid",
  async (site) => {
    const bytes = readFileSync("../tests/fixtures/weather/" + site.file);
    payload(new Uint8Array(bytes));
    const grid = await loadSite(site, signal);
    expect(fetch).toHaveBeenCalledWith("/stations/" + site.file, {
      signal,
      mode: "same-origin",
      redirect: "error",
    });
    expect(Buffer.from(grid).equals(gunzipSync(bytes))).toBe(true);
  },
);

it.each([
  { id: "../other" },
  { station: "00000000" },
  { name: null as unknown as string },
  { name: "  " },
  { altitude: 0.5 },
  { latitude: NaN },
  { latitude: 91 },
  { longitude: NaN },
  { longitude: -181 },
  { start: "" },
  { end: "" },
  { start: "2030-01-01" },
  { sha256: "bad" },
  { file: "/other" },
  { bytes: NaN },
  { bytes: 0 },
  { bytes: 150000 },
])("rejects malformed metadata %o", async (change) => {
  await expect(loadSite({ ...station, ...change }, signal)).rejects.toThrow(
    "metadata",
  );
});

it.each([404, 204])("reports missing data on HTTP %i", async (status) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status })),
  );
  await expect(loadSite(station, signal)).rejects.toThrow("Missing");
});

it.each([
  [-1, "Incomplete"],
  [1, "Oversized"],
  [0, "digest"],
] as const)(
  "checks the response before decoding (size change %i)",
  async (delta, message) => {
    payload(new Uint8Array(station.bytes + delta));
    await expect(loadSite(station, signal)).rejects.toThrow(message);
  },
);

it("limits expansion even for a correctly hashed file", async () => {
  const bytes = gzipSync(new Uint8Array(7305 * 90 + 1));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  payload(new Uint8Array(bytes));
  await expect(
    loadSite(
      {
        ...station,
        sha256,
        bytes: bytes.length,
        file: `${station.id}.${sha256}.bin`,
      },
      signal,
    ),
  ).rejects.toThrow("Oversized");
});

it("rejects malformed grids and unknown quality codes", () => {
  expect(() => validateGrid(new Uint8Array(90))).toThrow("Invalid rainfall");
  const grid = new Uint8Array(7305 * 90);
  grid[grid.length - 1] = 5;
  expect(() => validateGrid(grid)).toThrow("Invalid rainfall");
});
