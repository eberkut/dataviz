import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { expect } from "@playwright/test";
import { test, openPrices, projects, prices } from "./site";

const readouts: Record<string, string> = {
  prime: "amount",
  "rw-step": "rw-number",
  "race-delay": "race-minutes",
  "still-left": "still-sample",
  departure: "time",
  "ore-year": "year-value",
};

// Playwright routing disables the HTTP cache. Include the document and every
// loaded resource. Preview may serve uncompressed bytes, so report both sizes.
const stories = projects.flatMap((story) => [
  { ...story, interactive: !story.experiments.length },
  ...story.experiments.map((path) => ({
    ...story,
    slug: story.slug + path,
    interactive: true,
  })),
]);
for (const story of [undefined, ...stories]) {
  test(
    "cold load " + (story?.slug ?? "home"),
    async ({ page, browserName }) => {
      test.skip(browserName !== "chromium");
      const sizes: Promise<{ size: number; script: boolean }>[] = [];
      page.on("response", (response) => {
        sizes.push(
          response.body().then((body) => ({
            size: /\.(bin|png|webp|woff2|jpg|avif)$/.test(response.url())
              ? body.length
              : gzipSync(body).length,
            script: response.request().resourceType() === "script",
          })),
        );
      });
      if (story?.id === prices.id) await openPrices(page);
      else await page.goto(story?.slug ?? "./");
      await page.evaluate(() => document.fonts.ready);
      await page.waitForLoadState("networkidle");
      const files = await Promise.all(sizes);
      const gzip = files.reduce((sum, file) => sum + file.size, 0);
      const js = files
        .filter((file) => file.script)
        .reduce((sum, file) => sum + file.size, 0);
      const metrics = await page.evaluate(() => {
        const resources = ["navigation", "resource"].flatMap(
          (type) =>
            performance.getEntriesByType(type) as PerformanceResourceTiming[],
        );
        return {
          transfer: resources.reduce(
            (sum, resource) => sum + resource.transferSize,
            0,
          ),
          ready: performance.getEntriesByName("chart-ready")[0]?.startTime,
        };
      });
      expect(metrics.transfer).toBeLessThan(story ? 500000 : 300000);
      expect(gzip).toBeLessThan(story ? 500000 : 300000);
      expect(js).toBeLessThan(150000);
      const edition =
        story &&
        JSON.parse(readFileSync(".prepared/build.json", "utf8")).datasets[
          story.id
        ].edition;
      console.log({
        story: story?.slug ?? "home",
        edition,
        gzip,
        js,
        ...metrics,
      });
      if (!story?.interactive) return;
      expect(metrics.ready).toBeDefined();
      if (metrics.ready! > 2000) console.warn("Chart ready after two seconds");
      if (story.slug.endsWith("/still-running/"))
        await page.locator("#still-wait").click();
      const timings = await page
        .locator(
          Object.keys(readouts)
            .map((id) => "#" + id)
            .join(","),
        )
        .evaluate(async (element, outputs) => {
          const slider = element as HTMLInputElement;
          const output = document.getElementById(outputs[slider.id])!;
          const min = Number(slider.min);
          const step = Number(slider.step || 1);
          const steps = Math.floor((Number(slider.max) - min) / step);
          if (steps < 1) throw Error("No values to sample for " + slider.id);
          // Short ranges (e.g. publication years) need more than one pass.
          const intervals = Math.min(20, steps);
          const results = [];
          const frame = () =>
            new Promise((resolve) => requestAnimationFrame(resolve));
          for (let i = 0; results.length < 20; i++) {
            const index = i % (intervals + 1);
            const value = min + step * Math.round((index * steps) / intervals);
            if (value === slider.valueAsNumber) continue;
            await frame();
            const before = output.textContent;
            const start = performance.now();
            slider.valueAsNumber = value;
            slider.dispatchEvent(new Event("input", { bubbles: true }));
            await frame();
            await frame();
            results.push(performance.now() - start);
            if (
              !slider.validity.valid ||
              slider.valueAsNumber !== value ||
              output.textContent === before
            )
              throw Error(`No valid update for ${slider.id} at ${value}`);
          }
          return results.sort((a, b) => a - b);
        }, readouts);
      console.log(
        "Chromium, 1440 × 900, unthrottled, input to second frame (ms)",
        {
          p50: timings[9],
          p95: timings[18],
        },
      );
      if (timings[9]! > 100) console.warn("Typical response exceeds 100 ms");
    },
  );
}
