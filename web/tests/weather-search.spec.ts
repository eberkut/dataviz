import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { test } from "./site";
import { openWeather, path, production, offline } from "./weather-helpers";
import { AxeBuilder } from "@axe-core/playwright";

test.skip(!production, "Uses the full station directory and commune search");
const initial = "La Rochelle";
const ready = (page: Page) =>
  expect(page.locator("body")).toHaveAttribute("data-ready", "true");
const openSearch = async (page: Page) => {
  await openWeather(page);
  await page.locator("#find-station summary").click();
  await expect(page.locator("#finder-status")).toContainText(
    "Depuis la station de " + initial,
  );
  await expect(page.locator("#finder-status")).not.toContainText("Chargement");
};

test("a station remains keyboard selectable when the commune index arrives", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const station = page.locator("#matches button").first();
  const gate = Promise.withResolvers<void>();
  let center: { x: number; y: number; scroll: number };
  await page.route("**/places.json", async (route) => {
    await gate.promise;
    await route.continue();
  });
  await openWeather(page);
  await page.locator("#find-station summary").click();
  try {
    await expect(page.locator("#finder-status")).toContainText(
      "Chargement des communes",
    );
    await page.locator("#query").fill("saint");
    await expect(station).toContainText("Saint-Denis");
    await station.scrollIntoViewIfNeeded();
    await station.focus();
    await expect(station).toBeInViewport({ ratio: 0.99 });
    center = await station.evaluate((node) => {
      const box = node.getBoundingClientRect();
      return {
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        scroll: window.scrollY,
      };
    });
  } finally {
    gate.resolve();
  }
  await expect(page.locator("#places button").first()).toBeVisible();
  expect(
    await station.evaluate(
      (node, { x, y, scroll }) =>
        window.scrollY === scroll &&
        node.contains(document.elementFromPoint(x, y)),
      center,
    ),
  ).toBe(true);
  await expect(station).toBeFocused();
  await expect(station).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press("Enter");
  await expect(page.locator("#period")).toContainText("Saint-Denis");
});

test("a late commune status cannot move a tap target at enlarged text sizes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const gate = Promise.withResolvers<void>();
  await page.route("**/places.json", async (route) => {
    await gate.promise;
    await route.continue();
  });
  await openWeather(page);
  await page.addStyleTag({ content: "html{font-size:24px!important}" });
  await page.locator("#find-station summary").click();
  const station = page.locator("#matches button").nth(1);
  try {
    await expect(page.locator("#finder-status")).toContainText(
      "Chargement des communes",
    );
    await station.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await station.boundingBox();
    gate.resolve();
    await expect(page.locator("#finder-status")).toContainText(
      "Recherche par commune disponible",
    );
    expect(await station.boundingBox()).toEqual(box);
  } finally {
    gate.resolve();
  }
});

test("a map resize preserves the focused commune without stealing input focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSearch(page);
  const query = page.locator("#query");
  await query.fill("Rognac");
  const result = page.locator("#places button").first();
  await expect(result).toContainText("Rognac");
  const marker = page.locator('#locator [data-site="17300009"]');
  await expect(marker).toBeVisible();
  const resize = async (width: number) => {
    const x = await marker.getAttribute("cx");
    await page.setViewportSize({ width, height: 900 });
    await expect(marker).not.toHaveAttribute("cx", x!);
  };
  await resize(390);
  await expect(query).toBeFocused();
  await result.focus();
  await resize(1440);
  await expect(result).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#finder-status")).toContainText(
    "centre de Rognac",
  );
});

test("a comparison restores both stations and the selected day, including in an export", async ({
  page,
}) => {
  await openWeather(page, "?station=75114001&jour=2015-01-12#jours");
  await expect(page.locator("#calendar [aria-pressed=true]")).toHaveAttribute(
    "data-date",
    "2015-01-12",
  );
  await expect(page.locator("#jours")).toBeInViewport();
  await page.locator("#find-other").click();
  await expect(page.locator("#finder-status")).toContainText(
    "Depuis la station de Paris",
  );
  await page.locator("#query").fill("29120001");
  const row = page.locator('#matches [data-site="29120001"]');
  await expect(row).toContainText("en commun");
  await row.click();
  await expect(page.locator("#pair table")).toContainText("Lanvéoc");
  const common = await page.locator("#pair caption").innerText();
  await page.reload();
  await ready(page);
  await expect(page.locator("#pair caption")).toHaveText(common);
  const event = page.waitForEvent("download");
  await page.locator("#svg").click();
  const file = readFileSync(await (await event).path(), "utf8");
  for (const name of ["Montsouris", "Lanvéoc", "75114001", "29120001"])
    expect(file).toContain(name);
  await page.locator("#clear-other").click();
  await expect(page.locator("#pair")).toBeEmpty();
});

test("resizing preserves an open explanation for an excluded station", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSearch(page);
  await page.locator("#query").fill("La Rochelle");
  const details = page.locator("#unavailable details");
  const summary = details.locator("summary");
  await summary.focus();
  await summary.press("Enter");
  await expect(details.locator("p").first()).toBeVisible();
  const marker = page.locator('#locator [data-site="17300009"]');
  await expect(marker).toBeVisible();
  const x = await marker.getAttribute("cx");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(marker).not.toHaveAttribute("cx", x!);
  await expect(summary).toBeFocused();
  await expect(details.locator("p").first()).toBeVisible();
});

test("a region change clears the excluded station search", async ({ page }) => {
  await openSearch(page);
  await page.locator("#query").fill("29075001");
  await expect(page.locator("#unavailable")).toContainText("GUIPAVAS");
  await page.locator("#locator").scrollIntoViewIfNeeded();
  await page.locator("#locator select").selectOption("53");
  await expect(page.locator("#query")).toHaveValue("");
  await expect(page.locator("#matches button").first()).toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "32px"));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
});

test("a failed index can be retried and a missing commune index leaves station search usable", async ({
  page,
}) => {
  await page.route("**/directory.json", offline, { times: 1 });
  await page.route("**/places.json", offline);
  await page.goto(path + "?station=75114001");
  await expect(page.locator("#problem")).toBeVisible();
  await expect(page.locator("#find-station")).toBeHidden();
  await expect(page.locator("#results")).toBeHidden();
  await page.locator("#retry").click();
  await expect(page.locator("#period")).toContainText("Paris–Montsouris");
  await page.locator("#find-station summary").click();
  await expect(page.locator("#finder-status")).toContainText("indisponible");
  await page.locator("#query").fill("lanveoc");
  await page.locator('#matches [data-site="29120001"]').click();
  await expect(page.locator("#period")).toContainText("Lanvéoc");
});

test("retrying communes keeps the query and restores the usual order on edit", async ({
  page,
}) => {
  await page.route("**/places.json", offline, { times: 1 });
  await openWeather(page);
  await page.locator("#find-station summary").click();
  const query = page.locator("#query");
  await query.fill("saint");
  await page
    .getByRole("button", { name: "Réessayer de charger les communes" })
    .click();
  await expect(query).toBeFocused();
  await expect(query).toHaveValue("saint");
  await expect(page.locator("#places button").first()).toContainText("Saint");
  await expect(page.locator("#matches ~ #places")).toBeVisible();
  await query.fill("saint d");
  await expect(page.locator("#places ~ #matches")).toBeVisible();
});

test("phone search defers outlines until the map is nearby", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("regions-100m.geojson.gz"))
      requests.push(request.url());
  });
  await openSearch(page);
  expect(requests).toHaveLength(0);
  await page.getByRole("link", { name: "Voir la carte" }).click();
  await expect(page.locator("#locator select option")).toHaveCount(14);
  expect(requests).toHaveLength(1);
});

test("the open search has accessible names and controls", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  await openWeather(page);
  expect(requests.some((p) => /(?:directory|places)\.json$/.test(p))).toBe(
    false,
  );
  await page.locator("#find-station summary").click();
  await expect(page.locator("#locator select option")).toHaveCount(14);
  expect(requests.filter((p) => p.endsWith(".bin"))).toHaveLength(1);
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.map((v) => [
      v.id,
      v.nodes.map((n) => n.target),
    ]),
  ).toEqual([]);
});

test("pinning another point preserves the nearest eligible station", async ({
  page,
}) => {
  await openSearch(page);
  await page.locator("#query").fill("Pleyber-Christ");
  await page.locator("#places button").first().click();
  const nearest = page
    .locator("#matches button")
    .filter({ hasText: "La plus proche" });
  await expect(nearest).toContainText("Pleyber-Christ");
  await page.locator("#locator").scrollIntoViewIfNeeded();
  const point = page.locator('#locator [data-site="29277001"]');
  await point.click({ force: true });
  const options = page
    .locator(".locator-neighbours button")
    .filter({ hasText: "Sizun" });
  if (await options.count()) await options.first().click();
  await expect(page.locator("#matches button").first()).toContainText("Sizun");
  await expect(nearest).toContainText("Pleyber-Christ");
});

test("reset can supersede an unresolved station without showing its quality figures", async ({
  page,
}) => {
  await page.route("**/directory.json", offline);
  await page.goto(path + "?station=75114001");
  await expect(page.locator("#problem")).toBeVisible();
  await expect(page.locator("#find-station")).toBeHidden();
  await expect(page.locator("#quality")).toBeEmpty();
  await page.locator("#customize summary").click();
  await page.locator("#reset").click();
  await ready(page);
  await expect(page.locator("#period")).toContainText(initial);
  expect(new URL(page.url()).searchParams.get("station")).toBe("17300009");
});

test("the distance origin follows the search and uses the dated location", async ({
  page,
}) => {
  await openSearch(page);
  await page.locator("#query").fill("Rognac");
  await page.locator("#places button").first().click();
  const status = page.locator("#finder-status");
  await expect(status).toContainText("centre de Rognac");
  const suggestion = page
    .locator("#matches button")
    .filter({ hasText: "La plus proche" });
  await expect(suggestion).toHaveAttribute("data-site", "13103001-2006");
  await expect(suggestion).toContainText("15,5 km");
});

test("homonymous stations remain distinct in the comparison", async ({
  page,
}) => {
  await openWeather(page, "?station=36136001&comparer=84085004");
  await expect(page.locator("#pair")).toContainText("Murs (Indre)");
  await expect(page.locator("#pair")).toContainText("Murs (Vaucluse)");
});
