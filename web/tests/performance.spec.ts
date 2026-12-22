import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { expect } from "@playwright/test";
import { test, openPrices, projects, prices } from "./site";

// Playwright routing disables the HTTP cache. Include the document and every
// loaded resource. Preview may serve uncompressed bytes, so report both sizes.
for (const story of [undefined, ...projects]) {
  test("cold load " + (story?.id ?? "home"), async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    const sizes: Promise<{ size: number; script: boolean }>[] = [];
    page.on("response", (response) => {
      sizes.push(
        response.body().then((body) => ({
          size: /\.(png|webp|woff2|jpg|avif)$/.test(response.url())
            ? body.length
            : gzipSync(body).length,
          script: response.request().resourceType() === "script",
        })),
      );
    });
    if (story === prices) await openPrices(page);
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
    console.log({ story: story?.id ?? "home", edition, gzip, js, ...metrics });
    if (story !== prices) return;
    if (metrics.ready! > 2000) console.warn("Chart ready after two seconds");
    const timings = await page.locator("#prime").evaluate(async (slider) => {
      const results = [];
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
      for (let i = 0; i < 20; i++) {
        await frame();
        const start = performance.now();
        (slider as HTMLInputElement).value = String(5 * (i + 1));
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        await frame();
        await frame();
        results.push(performance.now() - start);
      }
      return results.sort((a, b) => a - b);
    });
    console.log("Chromium, 1440 × 900, unthrottled, slider to paint (ms)", {
      p50: timings[9],
      p95: timings[18],
    });
    if (timings[9]! > 100) console.warn("Typical response exceeds 100 ms");
  });
}
