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
  await expect(outcome).toContainText("B passed at 6:26");
  await expect(page.locator("#race-context")).toContainText("2 of 5");
  await page.reload();
  await expect(outcome).toContainText("B passed at 6:26");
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

test("the decision stays in view and separates a blind pick from a checked answer", async ({
  page,
}) => {
  await page.goto(route);
  await expect(page.locator(".race")).toContainText("a checker instantly");
  const table = page.locator(".race-cohort");
  await expect(table.getByRole("row", { name: /Blind pick/ })).toContainText(
    "46.61%",
  );
  await expect(
    table.getByRole("row", { name: /Best available/ }),
  ).toContainText("57.13%");
  for (const [width, height] of [
    [320, 640],
    [1440, 720],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [id, decision, result] of [
      ["1", "wait", "B passed at 6:26"],
      ["3", "reveal", "All five answers failed"],
      ["8", "first-choice", "You took the first at 9:01"],
    ]) {
      await page.locator("#race-case").selectOption(id);
      const button = page.locator("#race-" + decision);
      await button.evaluate(
        (element, edge) =>
          element.scrollIntoView({ block: edge ? "end" : "center" }),
        decision === "first-choice",
      );
      await button.focus();
      await button.press("Enter");
      await expect(button).toBeFocused();
      await expect(page.locator("#race-outcome")).toContainText(result);
      await expect(page.locator(".race-answer")).toBeInViewport({ ratio: 1 });
    }
  }
});

test("race markers align with the clock and enlarged tables scroll locally", async ({
  page,
}) => {
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(route);
    await expect(page.locator("#race-delay")).toBeEnabled();
    for (const id of ["1", "8"]) {
      await page.locator("#race-case").selectOption(id);
      if (id === "8") await page.locator("#race-delay").press("End");
      const offsets = await page.locator(".race-lanes").evaluate((lanes) => {
        const marker = lanes.querySelector('[data-result="Running"] span')!;
        const box = marker.getBoundingClientRect();
        const style = getComputedStyle(marker, "::after");
        const center =
          box.right -
          parseFloat(style.right) -
          parseFloat(style.width) / 2 +
          new DOMMatrix(style.transform).m41;
        const returned = lanes
          .querySelector('[data-result="Returned"] span')!
          .getBoundingClientRect();
        const track = marker.parentElement!.getBoundingClientRect();
        const now = parseFloat(
          getComputedStyle(lanes).getPropertyValue("--now"),
        );
        return [
          Math.abs(center - returned.right),
          Math.abs(center - track.left - (track.width * now) / 100),
        ];
      });
      expect(Math.max(...offsets)).toBeLessThan(1);
    }
  }
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addStyleTag({ content: ":root { font-size: 200% !important }" });
  await page.locator("#race-wait").click();
  await expect(page.locator("#race-outcome")).toContainText("You waited");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("race downloads preserve each decision for the same extra time", async ({
  page,
}) => {
  await page.goto(route + "?case=8&delay=30");
  const images = new Set<string>();
  for (const [id, caption] of [
    ["first-choice", "You took the first at 9:01."],
    ["wait", "You waited until 39:01."],
    ["reveal", "All grades shown. No choice recorded."],
  ]) {
    await page.locator("#race-" + id).click();
    for (const format of ["svg", "png"]) {
      const download = page.waitForEvent("download");
      await page.locator("#view-" + format).click();
      await download;
      const link = (await page.locator("#view-download").getAttribute("href"))!;
      if (format === "png") images.add(link);
      else {
        const svg = decodeURIComponent(link.slice(link.indexOf(",") + 1));
        expect(svg).toContain(caption);
        if (id === "first-choice")
          expect(svg).toContain("What if you waited 30 min");
        expect(svg).toContain("Blind pick at +30 min");
      }
    }
  }
  expect(images.size).toBe(3);
});
