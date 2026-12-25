import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { test } from "./site";
import { openWeather, offline } from "./weather-helpers";
import { production } from "./prepared";

test.skip(production, "Uses the six Brittany stations");
const boundaries = /\/regions-100m[^/]*\.gz$/;

async function openLocator(page: Page, query = "") {
  await openWeather(page, query);
  await page.locator("#find-station summary").click();
  await expect(page.locator("#matches button").first()).toBeVisible();
  await page.locator("#locator").scrollIntoViewIfNeeded();
}

test("the region filter and the accessible list describe the same sites", async ({
  page,
}) => {
  const downloads: string[] = [];
  page.on("request", (r) => downloads.push(r.url()));
  await openWeather(page);
  expect(downloads.filter((url) => boundaries.test(url))).toHaveLength(0);
  await page.locator("#find-station summary").click();
  const map = page.locator("#locator");
  await expect(page.locator("#matches button").first()).toBeVisible();
  await map.scrollIntoViewIfNeeded();
  const area = map.getByRole("combobox");
  const sites = map.locator("[data-site]");
  const rows = page.locator("#matches button");
  await expect(area).toHaveValue("53");
  await expect(sites).toHaveCount(6);
  await expect(map.locator(".locator-sparse")).toHaveCount(3);
  await expect(map.getByRole("img")).toHaveAccessibleName(/Bretagne.*Lanvéoc/);
  const sparse = await map
    .locator(".locator-sparse")
    .evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("data-site")).sort(),
    );
  expect(
    await rows
      .filter({ hasText: "Trop peu de relevés" })
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-site")).sort(),
      ),
  ).toEqual(sparse);
  await area.selectOption("94");
  await expect(map.getByRole("img")).toHaveAccessibleName(/Corse.*Aucun site/);
  await expect(rows).toHaveCount(0);
  await expect(sites).toHaveCount(0);
  await map.getByRole("button", { name: "Recentrer" }).click();
  await expect(area).toHaveValue("53");
  await expect(rows).toHaveCount(6);
  await map.getByRole("button", { name: "Vue d’ensemble" }).click();
  await expect(area).toHaveValue("");
  await expect(
    map.getByRole("group", { name: "Régions d’outre-mer" }),
  ).toHaveCount(0);
  await expect(sites).toHaveCount(6);
  expect(downloads.filter((url) => boundaries.test(url))).toHaveLength(1);
  expect(downloads.filter((url) => url.includes("/stations/"))).toHaveLength(1);
});

test("overlapping Brest marks offer both positions and focus the chosen list entry", async ({
  page,
}) => {
  await openLocator(page);
  const map = page.locator("#locator");
  const dot = map.locator('[data-site="29075001-2016"]');
  await expect(dot).toBeVisible();
  const xy = await dot.evaluate((s) => ({
    x: Number(s.getAttribute("cx")),
    y: Number(s.getAttribute("cy")),
  }));
  await map.getByRole("img").click({ position: xy });
  const options = map.locator(".locator-neighbours button");
  await expect(options).toHaveCount(2);
  await options.filter({ hasText: "2016–2025" }).click();
  const first = page.locator("#matches button").first();
  await expect(first).toHaveAttribute("data-site", "29075001-2016");
  await expect(first).toBeFocused();
  await first.press("Enter");
  await expect(page.locator("#period")).toContainText("63 sur 140");
  await page.locator("#find-station summary").click();
  await expect(map.locator(".locator-selected")).toContainText("2016–2025");
});

test("a leap day marks every short sample without hiding its location", async ({
  page,
}) => {
  // Exercise a server that sends the archive without Content-Encoding.
  await page.route(boundaries, (route) =>
    route.fulfill({
      path: fileURLToPath(
        new URL(
          "../../data/weather/locator/regions-100m.geojson.gz",
          import.meta.url,
        ),
      ),
      contentType: "application/gzip",
    }),
  );
  await openLocator(page, "?date=02-29&jours=1");
  await expect(page.locator("#locator .locator-sparse")).toHaveCount(6);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "34px"));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
});

test("the station list remains usable when the boundary file fails", async ({
  page,
}) => {
  await page.route(boundaries, offline);
  await openLocator(page);
  await expect(page.locator("#locator")).toContainText("Carte indisponible");
  await page.locator('#matches [data-site="29163003"]').click();
  await expect(page.locator("#period")).toContainText("Pleyber-Christ");
});
