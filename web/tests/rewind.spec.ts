import { expect } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { blockedScripts, test } from "./site";

const route = "are-we-there-yet/rewind/";

test("Rewind keeps future results out of the decision, then reveals the regression", async ({
  page,
}) => {
  await page.goto(route);
  const marker = page.getByRole("slider", { name: "Stopping step" });
  await expect(marker).toBeEnabled();
  await expect(page.locator("#rw-count")).toHaveText(
    "90 of 500 would pass with a limit of 25 steps",
  );
  await expect(page.locator("#rw-history")).toHaveText("1–22 fail, 23–25 pass");
  const section = page.getByRole("region", { name: "Choose a stopping step" });
  expect(await section.ariaSnapshot()).not.toContain("31–71");
  await page.getByRole("button", { name: "Show the finish" }).click();
  await expect(page.locator("#rw-history")).toContainText("31–71 fail");
  await expect(page.locator("#rw-result")).toHaveText(
    "By the finish, 4 lost a pass and 76 gained one. 86 passed at both points.",
  );
  await expect(page.locator("#rw-savings")).toContainText("55.4% of 27,569");
  await page.reload();
  await expect(page.locator("#rw-count")).toContainText("162 pass");
  await page.goBack();
  await expect(page.locator("#rw-result")).toBeEmpty();
  await marker.focus();
  for (let i = 0; i < 6; i++) await marker.press("ArrowRight");
  await expect(page.locator("#rw-history")).toContainText("31 fail");
  await page.getByRole("button", { name: "One step earlier" }).click();
  await expect(page.locator("#rw-history")).toContainText("23–30 pass");
  await page.getByRole("button", { name: "One step later" }).click();
  const selected = page.getByRole("button", { name: /Django #12155/ });
  await selected.press("Enter");
  await expect(selected).toBeFocused();
  await expect(selected).toHaveAccessibleDescription(
    "1–13 fail, 14–20 pass, 21–22 fail, 23–26 pass, 27–30 fail, 31 pass",
  );
  await expect(
    page.getByRole("button", { name: /Django #11276/ }),
  ).not.toHaveAttribute("aria-describedby");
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
    "177 of 500 pass with a 40-step limit. 219 pass at the finish.",
  );
  await expect(page.locator("#rw-history")).toContainText("18–36 pass");
  await expect(page.locator("#rw-result")).toContainText(
    "2 lost a pass and 44 gained one. 175 passed at both points",
  );
  await page.getByText("Step history for the eight examples").click();
  await page.getByText("How the replay works").click();
  await expect(page.locator(".rewind tbody tr")).toHaveCount(8);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expectAccessible(page, { scope: ".rewind", seriousOnly: true });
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
      "90 of 500 would pass with a limit of 25 steps",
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

test("the selected task and the cohort follow the same cutoff after reveal", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route);
  await expect(page.locator("#rw-trend")).toBeHidden();
  await page.locator("#rw-reveal").click();
  const summary = page.locator(".rw-row[aria-pressed=true] .rw-summary");
  await expect(summary).toHaveText(
    "Pass with a limit of 25 steps · fail at finish (step 71)",
  );
  await expect(page.locator("#rw-total")).toHaveText("162");
  await expect(page.locator("#rw-legend-value")).toBeVisible();
  await expect(page.locator("#rw-legend-value")).toHaveText("90");
  await expect(page.locator("#rw-trend")).toHaveAccessibleName(
    /At 25 steps, 90.*At 50, 142.*At 75, 157/,
  );
  const step = page.locator("#rw-step");
  await expect(step).toHaveAttribute(
    "aria-valuetext",
    /From step 24 to 25, 2 gained a pass and 3 lost a pass/,
  );
  await step.fill("42");
  await expect(page.locator("#rw-pair")).toHaveText("Step 41 → 42");
  await expect(page.locator("#rw-gained")).toHaveText("1");
  await expect(page.locator("#rw-lost")).toHaveText("1");
  await expect(page.locator("#rw-event-cursor")).toHaveAttribute("x1", "42");
  await step.fill("96");
  await expect(page.locator("#rw-value")).toHaveText("162");
  await expect(page.locator("#rw-result")).toContainText(
    "1 lost a pass and 1 gained one",
  );
  await step.press("End");
  await expect(page.locator("#rw-value")).toHaveText("162");
  await expect(page.locator("#rw-result")).toContainText("0 lost a pass");
  await page.locator("#rw-step").press("ArrowLeft");
  await expect(page.locator("#rw-result")).toContainText("1 lost a pass");
  await expect(page.locator("#rw-cursor")).toHaveAttribute("x1", "99");
  await page.locator("#rw-reveal").click();
  await expect(summary).toBeHidden();
  await expect(step).not.toHaveAttribute("aria-valuetext");
  await expect(page.locator("#rw-events")).toBeHidden();
  await expect(page.locator("#rw-trend")).toBeHidden();
});

test("changing the cap keeps the slider under the pointer as counts wrap", async ({
  page,
}) => {
  await page.goto(route + "?step=28&reveal=1");
  const slider = page.locator("#rw-step");
  await expect(slider).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [430, 1200]) {
    await page.setViewportSize({ width, height: 800 });
    await slider.fill("28");
    const start = await slider.boundingBox();
    for (const cap of [40, 60, 100, 1]) {
      await slider.fill(String(cap));
      expect((await slider.boundingBox())!.y).toBeCloseTo(start!.y, 0);
    }
  }
});

test("a flat step can conceal two changes", async ({ page }) => {
  await page.goto(route);
  await expect(page.locator("#rw-offset")).toBeHidden();
  await page.locator("#rw-reveal").click();
  await page.locator("#rw-offset").click();
  await expect(page.locator("#rw-step")).toBeFocused();
  await expect(page.locator("#rw-pair")).toHaveText("Step 41 → 42");
  await expect(page.locator("#rw-gained")).toHaveText("1");
  await expect(page.locator("#rw-lost")).toHaveText("1");
  await expect(page.locator("#rw-number")).toHaveText("42");
  await expect(page.locator("#rw-switch")).toContainText(
    "passed again at step 43",
  );
  await page.locator("#rw-agent").selectOption("openHands");
  await expect(page.locator("#rw-switch")).toBeHidden();
  await page.goBack();
  await expect(page.locator("#rw-count")).toContainText("130");
});
