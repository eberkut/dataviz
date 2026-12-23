import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { blockedScripts, test } from "./site";

const route = "are-we-there-yet/rewind/";

test("Rewind keeps future results out of the decision, then reveals the regression", async ({
  page,
}) => {
  await page.goto(route);
  const marker = page.getByRole("slider", { name: "Stopping step" });
  await expect(marker).toBeEnabled();
  await expect(page.locator("#rw-count")).toHaveText(
    "90 of 500 passed at step 25",
  );
  await expect(page.locator("#rw-history")).toHaveText("1–22 fail, 23–25 pass");
  const section = page.getByRole("region", { name: "Choose a stopping step" });
  expect(await section.ariaSnapshot()).not.toContain("31–71");
  await page.getByRole("button", { name: "Stop and reveal" }).click();
  await expect(page.locator("#rw-history")).toContainText("31–71 fail");
  await expect(page.locator("#rw-result")).toHaveText(
    "162 passed at the finish. 76 gained a pass, 4 lost one.",
  );
  await expect(page.locator("#rw-savings")).toContainText("55.4% of 27,569");
  await page.reload();
  await expect(page.locator("#rw-result")).toContainText("162 pass");
  await page.goBack();
  await expect(page.locator("#rw-result")).toBeEmpty();
  await marker.focus();
  for (let i = 0; i < 6; i++) await marker.press("ArrowRight");
  await expect(page.locator("#rw-history")).toContainText("31 fail");
  await page.getByRole("button", { name: "One step earlier" }).click();
  await expect(page.locator("#rw-history")).toContainText("23–30 pass");
  await page.getByRole("button", { name: "One step later" }).click();
  await page.getByRole("button", { name: /Django #12155/ }).click();
  await expect(page.locator("#rw-history")).toContainText("31 pass");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(marker).toHaveValue("25");
  await expect(page.locator("#rw-task")).toHaveText("Django #11276");
});

test("Rewind restores framework at narrow widths with accessible lane details", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(
    route + "?step=40&framework=openHands&lane=2&reveal=1&edition=2026-12",
  );
  await expect(page.locator("#rw-count")).toHaveText(
    "177 of 500 passed at step 40",
  );
  await expect(page.locator("#rw-history")).toContainText("18–36 pass");
  await expect(page.locator("#rw-result")).toContainText("219 pass");
  await page.getByText("Step history for the eight examples").click();
  await page.getByText("How the replay works").click();
  await expect(page.locator(".rewind tbody tr")).toHaveCount(8);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const audit = await new AxeBuilder({ page }).include(".rewind").analyze();
  expect(
    audit.violations.filter((v) => ["critical", "serious"].includes(v.impact!)),
  ).toEqual([]);
  await page.getByLabel("Agent framework").selectOption("mini");
  await expect(page.locator("#rw-result")).toBeEmpty();
  await expect(page.locator("#rw-history")).toContainText("31–40 fail");
});

test("Rewind still has a useful first answer without scripts", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await page.goto(route);
    await expect(page.locator("#rw-count")).toHaveText(
      "90 of 500 passed at step 25",
    );
    await expect(page.locator(".rw-row")).toHaveCount(8);
    await expect(page.getByRole("slider")).toBeDisabled();
  } finally {
    await page.close();
  }
});

test("the starting answer stays visible while scripts are unavailable", async ({
  page,
}) => {
  await page.route("**/*", (route) => {
    if (route.request().resourceType() !== "script") return route.fallback();
    blockedScripts.add(route.request());
    return route.abort();
  });
  await page.goto(route);
  await expect(page.locator("#rw-count")).toBeVisible({ timeout: 1000 });
  await expect(page.locator("#view-static")).toBeVisible();
  await expect(page.locator("#rw-step")).toBeDisabled();
  await expect(page.locator("#rw-history")).toBeVisible();
});
