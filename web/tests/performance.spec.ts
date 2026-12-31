import build from "../.prepared/build.json" with { type: "json" };
import { gzipSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";
import { test, openPortFilters, openPrices, projects, prices } from "./site";

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Chromium performance budgets",
);
const datasets: Record<string, { edition: string }> = build.datasets;

const readouts: Record<string, string> = {
  requests: "count",
  "race-size": "race-gb",
  prime: "amount",
  "rw-step": "rw-number",
  "race-delay": "race-minutes",
  "still-left": "still-sample",
  departure: "time",
  "ore-year": "year-value",
  year: "year-value",
};

function report(timings: number[]) {
  console.log("Chromium, 1440 × 900, unthrottled, input to second frame (ms)", {
    p50: timings[9],
    p95: timings[18],
  });
  if (timings[9]! > 100) console.warn("Typical response exceeds 100 ms");
}

async function measureFigaro(page: Page) {
  const downloads = async () =>
    (await page.requests()).filter((request) =>
      /\/figaro-[a-f0-9]{64}\.json$/.test(request.url()),
    );
  expect(await downloads()).toHaveLength(0);
  const { cold, timings } = await page
    .locator("select#year")
    .evaluate(async (element) => {
      const year = element as HTMLSelectElement;
      const scope = document.getElementById("scope")!;
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
      const timings = [];
      let cold = 0;
      for (let i = 0; i <= 20; i++) {
        const value = ["2023", "2022", "2024"][i % 3];
        await frame();
        if (year.value === value) throw Error("Year did not change");
        const start = performance.now();
        year.value = value;
        year.dispatchEvent(new Event("change", { bubbles: true }));
        // Only the first change needs the complete verified edition.
        await frame();
        while (
          i === 0 &&
          !scope.textContent.includes(value) &&
          performance.now() - start < 10000
        )
          await frame();
        await frame();
        const elapsed = performance.now() - start;
        if (
          year.value !== value ||
          !scope.textContent.includes(value) ||
          !scope.textContent.includes("Motor vehicles")
        )
          throw Error("No motor vehicle update for " + value);
        if (i === 0) cold = elapsed;
        else timings.push(elapsed);
      }
      return { cold, timings: timings.sort((a, b) => a - b) };
    });
  expect(await downloads()).toHaveLength(1);
  console.log("FIGARO first year change including edition download (ms)", cold);
  report(timings);
}

async function measureSelect(page: Page, selector: string, readout: string) {
  const timings = await page
    .locator(selector)
    .evaluate(async (element, output) => {
      const select = element as HTMLSelectElement;
      const answer = () => document.querySelector(output)!.textContent;
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
      const results = [];
      for (let i = 0; i < 20; i++) {
        const index = (select.selectedIndex + 1) % select.options.length;
        await frame();
        const before = answer();
        const start = performance.now();
        select.selectedIndex = index;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await frame();
        await frame();
        results.push(performance.now() - start);
        if (select.selectedIndex !== index || answer() === before)
          throw Error("No update for " + output + " at " + select.value);
      }
      return results.sort((a, b) => a - b);
    }, readout);
  report(timings);
}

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
  test("cold load " + (story?.slug ?? "home"), async ({ page }) => {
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
    const edition = story && datasets[story.id]!.edition;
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
    if (story.id === "figaro") return measureFigaro(page);
    if (story.id === "water")
      return measureSelect(page, "#month", '#uses button[data-use=""] b');
    if (story.slug.endsWith("/making-room/"))
      return measureSelect(page, ".film select:first-child", ".film-answer");
    if (story.slug.endsWith("/reading-everything/"))
      return measureSelect(page, ".scan-tools select", ".scan-answer");
    if (story.slug.endsWith("/still-running/"))
      await page.locator("#still-wait").click();
    if (story.id === "ports") await openPortFilters(page);
    const timings = await page
      .locator(
        Object.keys(readouts)
          .map((id) => "input#" + id)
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
    report(timings);
    if (story.slug.endsWith("/same-bytes/")) {
      await page.locator("#observations").click();
      console.log("Changing the month in observations");
      await measureSelect(page, ".observed select", ".observed .metrics");
    }
  });
}
