import { downloadFile } from "./download";
import { expect } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { test } from "./site";

const route = "are-we-there-yet/first-back-or-first-green/";

test("race keeps grades hidden until a choice, supports a different deadline and browser history", async ({
  page,
}) => {
  await page.goto(route);
  const lanes = page.locator(".race-lanes");
  const outcome = page.locator("#race-outcome");
  await expect(page.locator("#race-first-choice")).toBeEnabled();
  const selection = page.locator("#race-selection");
  await expect(selection).toBeHidden();
  await expect(page.locator("#race-first-choice")).toHaveAccessibleName(
    "Use the first solution",
  );
  await expect(page.locator("#race-wait")).toHaveAccessibleName(
    "Wait 5 more minutes",
  );
  await expect(page.locator("#race-interval")).toHaveText("5 min extra");
  await expect(lanes.locator("[data-milestone]")).toHaveCount(0);
  await expect(page.locator("#race-reveal")).toHaveAccessibleName(
    "Show all five results",
  );
  await expect(lanes.getByText("Running")).toHaveCount(4);
  expect(await lanes.ariaSnapshot()).not.toMatch(/Passed|Failed|6:26/);
  await page.locator("#race-first-choice").click();
  await expect(selection).toBeVisible();
  await expect(selection).toContainText("5 of 10 · 50.00%");
  await expect(selection).toContainText("857 of 8,197 · 10.46%");
  await expect(outcome).toContainText("The first solution failed at 3:50.");
  await expect(lanes.getByText("Passed late", { exact: true })).toHaveCount(2);
  await page.locator("#race-wait").click();
  await expect(outcome).toContainText("B passed at 6:26");
  await expect(page.locator("#race-answer")).toHaveAccessibleDescription(
    "E failed → B passed · +2:37",
  );
  await expect(lanes.getByText("Passed", { exact: true })).toHaveCount(1);
  await expect(lanes.getByText("Passed late")).toHaveCount(1);
  await expect(lanes.locator("tr[data-milestone] th")).toHaveText(["B", "E"]);
  await expect(page.locator("#race-context")).toContainText("2 of 5");
  await page.reload();
  await expect(outcome).toContainText("B passed at 6:26");
  await page.goBack();
  await expect(outcome).toContainText("The first solution failed at 3:50.");
  const delay = page.locator("#race-delay");
  await delay.press("Home");
  await expect(page.locator("#race-wait")).toHaveAccessibleName(
    "Wait 1 more minute",
  );
  await delay.press("ArrowRight");
  await expect(lanes.getByText("Passed late", { exact: true })).toHaveCount(2);
  await expect(outcome).toContainText("after the 5:50 deadline");
  await expect(selection).toBeVisible();
  await expect(page.locator("#race-cohort-delay")).toHaveValue("2");
  await expect(selection).toContainText("633 of 8,197 · 7.72%");
  await expect(page.locator("#race-blind")).toHaveText("+0.21");
  await expect(page.locator(".race-cohort")).toContainText("4,459 / 8,197");
  await page.locator("#race-wait").click();
  await expect(outcome).toContainText("after your 5:50 deadline");
  await page.locator("#race-case").selectOption("2");
  await expect(lanes.getByText("Returned")).toHaveCount(1);
  await page.locator("#race-reset").click();
  await expect(delay).toHaveValue("5");
  await expect(page.locator("#race-case")).toHaveValue("1");
});

test("all three curves follow the selected deadline and restore on Back", async ({
  page,
}) => {
  await page.goto(route);
  const marker = page.locator("#race-cursor");
  const rates = page.locator(".race-key b");
  const lines = page.locator(".race-plot polyline");
  await expect(lines).toHaveCount(3);
  for (const line of await lines.all())
    expect(
      await line.evaluate((el: SVGPolylineElement) => el.points.length),
    ).toBe(31);
  await expect(rates).toHaveText(["57.13%", "46.68%", "46.61%"]);
  await page.locator("#race-delay").press("End");
  await expect(marker).toHaveAttribute("transform", "translate(600)");
  await expect(page.locator("#race-blind")).toHaveText("−2.19");
  await expect(rates).toHaveText(["60.71%", "46.68%", "44.48%"]);
  await page.locator("#race-reset").click();
  await expect(marker).toHaveAttribute("transform", "translate(100)");
  await page.goBack();
  await expect(marker).toHaveAttribute("transform", "translate(600)");
  await expect(page.locator("#race-blind")).toHaveText("−2.19");
});

test("the cohort slider explores revealed deadlines without changing the original choice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto(route + "?delay=5&decision=wait");
  const pressed = page.locator('.race-controls [aria-pressed="true"]');
  await expect(pressed).toHaveId("race-wait");
  const cohort = page.locator("#race-cohort-delay");
  const trial = page.locator("#race-delay");
  const outcome = page.locator("#race-outcome");
  await expect(outcome).toContainText("before your 8:50 deadline");
  await cohort.press("Home");
  await cohort.press("ArrowRight");
  await expect(cohort).toBeFocused();
  await expect(trial).toHaveValue("2");
  await expect(outcome).toContainText("after the 5:50 deadline");
  await expect(page.locator("#race-end")).toHaveText("5:50");
  await expect(page).toHaveURL(/delay=2&decision=reveal/);
  await expect(pressed).toHaveId("race-reveal");
  await expect(page.locator("#race-blind")).toHaveText("+0.21");
  await page.goBack();
  await expect(cohort).toHaveValue("5");
  await expect(pressed).toHaveId("race-wait");
  await expect(outcome).toContainText("before your 8:50 deadline");
  await page.goForward();
  await expect(trial).toHaveValue("2");
  await page.locator("#race-wait").click();
  await trial.press("End");
  await expect(cohort).toHaveValue("30");
  await expect(outcome).toContainText("before the 33:50 deadline.");
  await expect(page).toHaveURL(/delay=30&decision=reveal/);
  await page.reload();
  await expect(cohort).toHaveValue("30");
  await expect(page.locator("#race-blind")).toHaveText("−2.19");
  await downloadFile(page, "#view-svg");
  const svg = decodeURIComponent(
    (await page.locator("#view-download").getAttribute("href"))!,
  );
  expect(svg).toContain("Deadline 33:50");
  expect(svg).toContain("Blind pick −2.19");
  expect(svg).not.toContain("your 33:50 deadline");
  await page.goBack();
  await expect(cohort).toHaveValue("2");
  await expect(outcome).toContainText("after your 5:50 deadline");
});

test("race table remains readable at narrow widths", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route + "?delay=30&case=6&decision=reveal");
  await expect(page.locator("#race-delay")).toHaveValue("30");
  await page.getByText("How the race works").click();
  for (const tick of await page.locator(".race-plot > span").all()) {
    const lines = await tick.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    });
    expect(lines).toBe(1);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expectAccessible(page, { scope: ".race", seriousOnly: true });
});

test("the decision stays in view and separates a blind pick from a checked answer", async ({
  page,
}) => {
  await page.goto(route);
  await expect(page.locator(".race")).toContainText(
    "assume an instant, perfect test",
  );
  const table = page.locator(".race-cohort");
  await expect(table.getByRole("row", { name: /Blind pick/ })).toContainText(
    "46.61%",
  );
  await expect(
    table.getByRole("row", { name: /Perfect checker at/ }),
  ).toContainText("57.13%");
  for (const [width, height] of [
    [320, 640],
    [1440, 720],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [id, decision, result] of [
      ["1", "wait", "B passed at 6:26"],
      ["3", "reveal", "All five solutions failed"],
      ["8", "first-choice", "The first solution failed at 9:01"],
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
  await expect(page.locator("#race-outcome")).toContainText(
    "before your 39:01 deadline",
  );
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
    ["first-choice", "The first solution failed at 9:01."],
    ["wait", "before your 39:01 deadline."],
    ["reveal", "before the 39:01 deadline."],
  ]) {
    await page.locator("#race-" + id).click();
    for (const format of ["svg", "png"]) {
      await downloadFile(page, "#view-" + format);
      const link = (await page.locator("#view-download").getAttribute("href"))!;
      if (format === "png") images.add(link);
      else {
        const svg = decodeURIComponent(link.slice(link.indexOf(",") + 1));
        expect(svg).toContain(caption);
        expect(svg).toContain("A failed → D passed · +5:06");
        if (id === "first-choice")
          expect(svg).toContain("What if you waited 30 min");
        expect(svg).toContain("Blind pick at +30 min");
        expect(svg).toContain("Blind pick −2.19");
        expect(svg).toContain("translate(600)");
        expect(svg).toContain("A perfect checker finds any pass in time");
      }
    }
  }
  expect(images.size).toBe(3);
});
