import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { test } from "./site";
import { path, production as full } from "./weather-helpers";

const site = full ? "La Rochelle" : "Lanvéoc";

test("the historical result and the quality sensitivity agree before scripts run", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto(path);
    await expect(page.locator("#period")).toContainText(site);
    await expect(page.locator("#answer strong")).toHaveText(
      full ? ["97", "110", "133"] : ["90", "103", "121"],
    );
    await expect(page.locator("#quality-link")).toContainText(
      "Sans eux, aucune journée complète",
    );
  } finally {
    await page.close();
  }
});

test("weather answers stay legible and date changes reuse the opening observations", async ({
  page,
  browserName,
}) => {
  const grids: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".bin")) grids.push(r.url());
  });
  await page.goto(path);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await page.evaluate(() => document.fonts.ready);
  const benefit = page.locator("#benefit"),
    note = page.locator("#interpretation");
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const a = await benefit.boundingBox(),
      b = await note.boundingBox();
    expect(a!.y + a!.height).toBeLessThanOrEqual(b!.y);
    const credits = await page
      .locator("#sources p")
      .filter({ hasText: "Météo-France" })
      .boundingBox();
    const downloads = await page
      .locator("#sources p")
      .filter({ hasText: "Méthode détaillée" })
      .boundingBox();
    expect(credits!.y + credits!.height).toBeLessThanOrEqual(downloads!.y);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.locator("#quality-link").click();
  await expect(page.locator("#quality")).toContainText(
    "aucune journée n’est complète",
  );
  await page.locator("#customize summary").click();
  await page.locator("#month").selectOption("2");
  await page.locator("#date").selectOption("29");
  await page.locator("#days").selectOption("1");
  await expect(page.locator("#answer")).toContainText("dix");
  await expect(page.locator("#svg")).toBeHidden();
  await page.locator("#broaden").click();
  await expect(page.locator("#answer strong")).toHaveCount(3);
  expect(grids).toHaveLength(1);
  if (browserName === "chromium") {
    const audit = await new AxeBuilder({ page }).analyze();
    expect(
      audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    ).toEqual([]);
  }
});

test("a commune search stays local and comparisons count only shared dates", async ({
  page,
}) => {
  test.skip(!full);
  await page.goto(path);
  await page.locator("#find-other").click();
  await expect(page.locator("#locator [data-site]")).toHaveCount(804);
  await expect(page.locator("#finder-status")).not.toContainText("Chargement");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.locator("#query").fill("97400");
  await page.locator("#places button").first().click();
  await expect(page.locator("#finder-status")).toContainText(
    "France métropolitaine",
  );
  await expect(page.locator("#matches button")).toHaveCount(0);
  await page.locator("#locator select").selectOption("94");
  await expect(page.locator("#locator [data-site]")).toHaveCount(15);
  await page.locator("#query").fill("75014");
  await page.locator("#places button").first().press("Enter");
  const match = page.locator("#matches button").first();
  await expect(match).toContainText("136/140");
  expect(requests).toEqual([]);
  await match.press("Enter");
  const pair = page.locator("#pair");
  await expect(pair.locator("td")).toHaveText([
    "95",
    "108",
    "108",
    "118",
    "129",
    "129",
  ]);
  await expect(pair.locator("caption")).toContainText("136 dates communes");
  await page.locator("#flex").selectOption("0");
  await expect(pair.locator("tbody th")).toHaveText([
    /Heure fixe.*À 10 h/,
    /Avec votre marge.*À 10 h/,
    /Sans contrainte.*De 9 h à 15 h/,
  ]);
  await page.reload();
  await expect(pair).toContainText("Paris–Montsouris");
  const download = page.waitForEvent("download");
  await page.locator("#svg").click();
  const svg = readFileSync(await (await download).path(), "utf8");
  expect(svg).toContain("136 sur 140");
  expect(svg).not.toContain("Étude locale");
});

test("a refreshed directory cannot mix editions even when the opening grid is unchanged", async ({
  page,
}) => {
  await page.route("**/directory.json", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), manifestSha256: "0".repeat(64) },
    });
  });
  await page.goto(path);
  await page.locator("#find-other").click();
  await expect(page.locator("#retry-index")).toBeVisible();
  await expect(page.locator("#period")).toContainText(site);
  await page.unroute("**/directory.json");
  await page.locator("#retry-index").click();
  await expect(page.locator("#matches button").first()).toBeVisible();
});

test("shared dates and stations survive a delayed directory", async ({
  page,
}) => {
  test.skip(!full);
  const gate = Promise.withResolvers<void>();
  await page.route("**/directory.json", async (route) => {
    await gate.promise;
    await route.continue();
  });
  await page.goto(
    path + "?station=75114001&comparer=29120001&date=06-10&duree=240",
  );
  try {
    await page.locator("#customize summary").click();
    await expect(page.locator("#find-station")).toBeHidden();
    await expect(page.locator("#duration")).toBeDisabled();
    await expect(page.locator("#duration")).toHaveValue("240");
    await expect(page.locator("#reset")).toBeEnabled();
  } finally {
    gate.resolve();
  }
  await page.locator("#duration").selectOption("120");
  await expect(page.locator("#pair")).toContainText("Lanvéoc");
  await expect(page.locator("#period")).toContainText("Paris–Montsouris");
  await expect(page.locator("#period")).toContainText("10 juin");
  await expect(page).toHaveURL(/duree=120/);
});

test("a later-only departure at the end of the day explains the unrestricted benchmark", async ({
  page,
}) => {
  await page.goto(path + "?depart=15-00&retard=1");
  await expect(page.locator("#gain")).toContainText("dernier horaire");
  await expect(page.locator("#explain")).toContainText("hors de votre marge");
  await expect(page.locator("#answer b")).toHaveText([
    "Heure fixe",
    "Avec votre marge",
    "Sans contrainte",
  ]);
});
