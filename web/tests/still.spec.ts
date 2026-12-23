import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { test } from "./site";

const route = "are-we-there-yet/still-running/";

test("wait and restart shares use the same pairs and the interval governs the verdict", async ({
  page,
}) => {
  await page.goto(route);
  const diff = page.locator("#still-difference");
  const grid = page.locator("#still-grid");
  const sample = page.locator("#still-sample");
  await expect(sample).toContainText("16,390 runs");
  await expect(sample).toContainText("65,560 pairs");
  expect(await page.locator(".still").ariaSnapshot()).not.toContain("19.04%");
  await expect(page.locator("#still-surface path")).toHaveCount(0);
  await page.locator("#still-restart").click();
  await expect(diff).toContainText("+9.67");
  await expect(page.locator("#still-bars")).toContainText("19.04%");
  await expect(page.locator("#still-bars")).toContainText("9.37%");
  await page.getByText("See the pair counts").click();
  await expect(page.locator("#still-counts td")).toHaveText([
    "3,247",
    "9,237",
    "2,899",
    "50,177",
  ]);
  await page.locator("#still-left").fill("30");
  await expect(diff).toContainText("−0.32");
  await expect(page.locator("#still-result")).toContainText(
    "No clear advantage",
  );
  await expect(page).toHaveURL(/left=30/);
  await page.reload();
  await expect(diff).toContainText("−0.32");
  await grid.press("ArrowLeft");
  await expect(page.locator("#still-left")).toHaveValue("29");
  await grid.press("ArrowDown");
  await expect(page.locator("#still-elapsed")).toHaveValue("11");
  await page.locator("#still-elapsed").fill("0");
  await expect(diff).toContainText("0.00");
  await page.locator("#still-reset").click();
  await expect(page.locator("#still-surface path")).toHaveCount(0);
  await page.goBack();
  await expect(page.locator("#still-elapsed")).toHaveValue("0");
});

test("the heatmap supports taps and table access on phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route);
  await page.locator("#still-wait").click();
  await page.locator("#still-grid").click({ position: { x: 2, y: 2 } });
  await expect(page.locator("#still-left")).toHaveValue("1");
  await expect(page.locator("#still-elapsed")).toHaveValue("0");
  await page.getByText("How the comparison works").click();
  await page.getByText("See the pair counts").click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const audit = await new AxeBuilder({ page }).include(".still").analyze();
  expect(
    audit.violations.filter((v) => ["critical", "serious"].includes(v.impact!)),
  ).toEqual([]);
});

test("typed times use the same bounds as links, and moving invalidates exports", async ({
  page,
}) => {
  await page.goto(route);
  const left = page.locator("#still-left");
  await expect(left).toBeEnabled();
  await left.selectText();
  await left.pressSequentially("46");
  await page.locator("#still-wait").click();
  await expect(left).toHaveValue("45");
  await expect(page.locator("#still-difference")).toContainText("−2.20");
  const download = page.waitForEvent("download");
  await page.locator("#view-svg").click();
  await download;
  await expect(page.locator("#view-download")).toBeVisible();
  await page.locator("#still-grid").press("ArrowDown");
  await expect(page.locator("#view-download")).toBeHidden();
  await expect(page.locator("#still-elapsed")).toHaveValue("11");
});
