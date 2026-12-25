import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect } from "@playwright/test";
import preparedBuild from "../.prepared/build.json" with { type: "json" };
import { snapshot } from "../src/projects/prices/schema";
import { prices, test, waitForPrices } from "./site";

// Keep the frozen June data intact. All additional quotes are synthetic.
function nextYear() {
  const data = snapshot.parse(
    JSON.parse(readFileSync("../tests/fixtures/prices.json", "utf8")),
  );
  data.edition = "2027-W01";
  data.retrieved = "2027-01-11";
  data.weeks.push("2026-12-24", "2026-12-31", "2027-01-07");
  for (const series of data.series) {
    series.values.push([null, null], [null, null], [null, null]);
    if (series.key !== "courgette-vrac" && series.key !== "courgette-filet")
      continue;
    data.weeks.forEach((date, i) => {
      if (date.slice(5, 7) === "07") series.values[i] = [230, 260];
      if (date.slice(5, 7) === "08") series.values[i] = [230, null];
      if (date === "2026-12-31" || date === "2027-01-07")
        series.values[i] = [245, 245];
    });
  }
  return snapshot.parse(data);
}

// Exercise Astro's server-rendered rings and labels as well as the enhanced view.
// The temporary production profile exercises the real stale warning.
function build(root: string) {
  for (const file of [
    "src",
    "public",
    "astro.config.mjs",
    "package.json",
    "tsconfig.json",
  ])
    cpSync(file, join(root, file), { recursive: true });
  symlinkSync(resolve("node_modules"), join(root, "node_modules"), "dir");
  const prepared = join(root, ".prepared");
  mkdirSync(prepared);
  for (const name of [
    "materials.json",
    "waiting.json",
    "waiting.supplement.json",
    "weather.json",
    "weather-assets",
  ])
    cpSync(join(".prepared", name), join(prepared, name), { recursive: true });
  const data = nextYear();
  const bytes = JSON.stringify(data);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  writeFileSync(join(prepared, "prices.json"), bytes);
  writeFileSync(
    join(prepared, "build.json"),
    JSON.stringify({
      profile: "production",
      revision: "synthetic",
      datasets: {
        ...preparedBuild.datasets,
        prices: { edition: data.edition, sha256 },
      },
    }),
  );
  execFileSync(
    process.execPath,
    [resolve("node_modules/astro/bin/astro.mjs"), "build"],
    {
      cwd: root,
      env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
      timeout: 60000,
    },
  );
}

test.skip(preparedBuild.profile !== "fixtures", "Uses the frozen edition");
test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Chromium rollover check",
);

test("fixture layout at the seventh ring and year boundary", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(90000);
  const temp = mkdtempDisposableSync(join(tmpdir(), "prices-"));
  try {
    build(temp.path);
    await page.route(baseURL + "**", async (route) => {
      const pathname = new URL(route.request().url()).pathname.slice(
        new URL(baseURL!).pathname.length,
      );
      const file = pathname.endsWith("/") ? pathname + "index.html" : pathname;
      await route.fulfill({ path: join(temp.path, "dist", file) });
    });
    await page.setViewportSize({ width: 320, height: 900 });
    await page.addInitScript(() => {
      Date.now = () =>
        Date.parse(
          sessionStorage.getItem("survey-clock") ?? "2027-01-27T23:59:59Z",
        );
    });
    await page.goto(prices.slug + "?mois=1&jeudi=2027-01-07&edition=2027-W01");
    await waitForPrices(page);
    await expect(page.locator("#stale")).toBeHidden();
    await expect(page.locator("#unavailable")).toBeHidden();
    await expect(page.locator(".guide")).toContainText("2027");
    await expect(page.locator("#wheel path[data-date]")).toHaveCount(365);
    await expect(page.locator("#wheel path.future")).toHaveCount(51);
    await expect(page.locator("#wheel .chosen")).toHaveAttribute(
      "data-date",
      "2027-01-07",
    );
    await expect(page.locator("#inspection")).toContainText("07/01/2027");
    await expect(page.locator("#count")).toHaveText("1/1");
    await expect(page.locator("#annual-context")).toContainText("07/01/2027");
    await expect(page.locator("#month-7")).toContainText("27/27");
    await expect(page.locator("#month-7")).toContainText("6 années");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    if (process.env.SCREENSHOTS === "1")
      await expect(page).toHaveScreenshot("january-320.png", {
        maxDiffPixelRatio: 0.01,
      });
    await page.locator("#mois").selectOption("8");
    await expect(page.locator("#basis")).toContainText("26 semaines sur 26");
    await expect(page.locator("#count")).toHaveText("—");
    await page.locator("#mois").selectOption("6");
    await expect(page.locator("#count")).toHaveText("16/17");
    await page.locator(".switch label").last().click();
    await expect(page.locator("#count")).toHaveText("3/17");
    await page.locator("#mois").selectOption("12");
    await page.locator("#week").selectOption("2026-12-31");
    await expect(page).toHaveURL(/jeudi=2026-12-31/);
    await page.evaluate(() =>
      sessionStorage.setItem("survey-clock", "2027-01-28T00:00:00Z"),
    );
    await page.reload();
    await waitForPrices(page);
    await expect(page.locator("#stale")).toBeVisible();
    await expect(page.locator("#inspection")).toContainText("31/12/2026");
    await expect(page.locator("#wheel .chosen")).toHaveAttribute(
      "data-date",
      "2026-12-31",
    );
  } finally {
    temp.remove();
  }
});
