import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

// Run only against the reduced artifacts. No published route or network access.
const folder = process.argv[2];
if (!folder) throw new Error("Provide the directory of merged weather groups");

const cases = [
  ["29", "29075001", [85, 99, 120, 140]],
  ["75", "75114001", [108, 118, 129, 136]],
] as const;
const browser = await chromium.launch();
try {
  for (const [group, id, expected] of cases) {
    const meta = JSON.parse(
      await readFile(join(folder, group + ".json"), "utf8"),
    );
    assert.equal(meta.version, 1);
    assert.equal(meta.basis, "UTC");
    assert.equal(meta.code, group);
    assert.deepEqual(meta.grid, {
      codec: "gzip-uint8",
      slots: 1753200,
      stamp: "end",
      start: "2006-01-01T00:00",
      stepMinutes: 6,
    });
    const station = meta.stations.find((s: { id: string }) => s.id === id);
    const bytes = await readFile(join(folder, group + "-" + id + ".bin"));
    assert.equal(bytes.length, station.bytes);
    for (const timezoneId of [
      "Europe/Paris",
      "America/Cayenne",
      "Asia/Tokyo",
    ]) {
      const page = await browser.newPage({ timezoneId });
      await page.route("**/*", (route) => {
        switch (route.request().url()) {
          case "https://weather.invalid/":
            return route.fulfill({
              contentType: "text/html",
              body: "<!doctype html>",
            });
          case "https://weather.invalid/station.bin":
            return route.fulfill({
              contentType: "application/octet-stream",
              body: bytes,
            });
          default:
            return route.abort();
        }
      });
      await page.goto("https://weather.invalid/");
      const result = await page.evaluate(async () => {
        const payload = await (await fetch("/station.bin")).arrayBuffer();
        const digest = new Uint8Array(
          await crypto.subtle.digest("SHA-256", payload),
        ).toHex();
        const stream = new Blob([payload])
          .stream()
          .pipeThrough(new DecompressionStream("gzip"));
        const grid = new Uint8Array(await new Response(stream).arrayBuffer());
        if (grid.length !== 1753200 || grid.some((v) => v > 4))
          throw new Error("Invalid grid");
        let fixed = 0,
          flexible = 0,
          any = 0,
          eligible = 0,
          strictDays = 0;
        for (let year = 2006; year <= 2025; year++) {
          for (let day = 10; day <= 16; day++) {
            // In January, 09:06 in Paris is 08:06 UTC, the first interval end.
            const first =
              (Date.UTC(year, 0, day, 8, 6) - Date.UTC(2006, 0, 1)) / 360000;
            const slots = grid.subarray(first, first + 90);
            if (slots.includes(0)) continue;
            eligible++;
            if (slots.every((v) => v <= 2)) strictDays++;
            const dry = (start: number) =>
              slots
                .subarray(start, start + 30)
                .every((v) => v === 1 || v === 3);
            const starts = Array.from({ length: 61 }, (_, i) => i);
            if (dry(10)) fixed++;
            if (starts.slice(0, 21).some(dry)) flexible++;
            if (starts.some(dry)) any++;
          }
        }
        return { digest, strictDays, counts: [fixed, flexible, any, eligible] };
      });
      assert.equal(result.digest, station.sha256);
      assert.deepEqual(result.counts, expected);
      assert.equal(result.strictDays, 0);
      console.log(id, timezoneId, result.counts);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
