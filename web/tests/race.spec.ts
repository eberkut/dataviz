import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { test } from "./site";

const route = "are-we-there-yet/first-back-or-first-green/";

test("race keeps grades hidden until a choice, supports a different deadline and browser history", async ({
  page,
}) => {
  await page.goto(route);
  const lanes = page.locator(".race-lanes");
  const outcome = page.locator("#race-outcome");
  await expect(page.locator("#race-first-choice")).toBeEnabled();
  await expect(lanes.getByText("Running")).toHaveCount(4);
  expect(await lanes.ariaSnapshot()).not.toMatch(/Passed|Failed|6:26/);
  await page.locator("#race-first-choice").click();
  await expect(outcome).toContainText("No pass");
  await expect(lanes.getByText("Passed")).toHaveCount(2);
  await page.locator("#race-wait").click();
  await expect(outcome).toContainText("A pass");
  await expect(page.locator("#race-context")).toContainText("2 of 5");
  await page.reload();
  await expect(outcome).toContainText("A pass");
  await page.goBack();
  await expect(outcome).toContainText("No pass");
  const delay = page.locator("#race-delay");
  await delay.press("Home");
  await delay.press("ArrowRight");
  await expect(lanes.getByText("Running")).toHaveCount(4);
  await expect(page.locator(".race-cohort")).toContainText("4,459 / 8,197");
  await page.locator("#race-wait").click();
  await expect(outcome).toContainText("No pass");
  await page.locator("#race-case").selectOption("2");
  await expect(lanes.getByText("Returned")).toHaveCount(1);
  await page.locator("#race-reset").click();
  await expect(delay).toHaveValue("5");
  await expect(page.locator("#race-case")).toHaveValue("1");
});

test("race table remains readable at narrow widths", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route + "?delay=30&case=6&decision=reveal");
  await expect(page.locator("#race-delay")).toHaveValue("30");
  await page.getByText("How the race works").click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const audit = await new AxeBuilder({ page }).include(".race").analyze();
  expect(
    audit.violations.filter((v) => ["critical", "serious"].includes(v.impact!)),
  ).toEqual([]);
});
