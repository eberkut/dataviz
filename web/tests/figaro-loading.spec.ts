import { expect, test } from "@playwright/test";
import { projects } from "./site";
const route = projects.find((p) => p.id === "figaro")!.slug;
const edition = "**/figaro-*.json";

for (const failure of ["offline", "changed", "missing"]) {
  test(
    "recover the requested account when the download is " + failure,
    async ({ page }) => {
      await page.route(
        edition,
        async (route) => {
          if (failure === "offline") return route.abort("internetdisconnected");
          if (failure === "missing") return route.fulfill({ status: 404 });
          // A valid edition with different bytes must still fail the integrity check.
          const original = await route.fetch();
          await route.fulfill({
            response: original,
            body: (await original.text()) + " ",
          });
        },
        { times: 1 },
      );
      await page.goto(route + "?industry=C26&producer=EE");
      await expect(page.locator("#retry")).toBeVisible();
      await expect(page.locator("#status")).toContainText(
        /electronics.*Motor vehicles/,
      );
      await expect(page.locator("#scope")).toContainText("Motor vehicles");
      await expect(page.locator("#fallback")).toContainText(
        "Motor vehicles · 2024",
      );
      await expect(page.locator("#heading")).toHaveText("Estonia");
      await expect(page.locator("#direct")).toHaveText("€20.63");
      await expect(page.locator("#view-tools")).toBeHidden();
      await page.locator("#retry").click();
      await expect(page.locator("#heading")).toHaveText("Estonia");
      await expect(page.locator("#direct")).toHaveText("€19.59");
      await expect(page.locator("#view-tools")).toBeVisible();
    },
  );
}
test("a single in-flight download respects Back and later choices", async ({
  page,
}) => {
  let count = 0;
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(edition, async (route) => {
    count++;
    await promise;
    await route.continue();
  });
  await page.goto(route);
  await page.locator("#industry").selectOption("C26");
  await expect(page.locator("#status")).toContainText("Loading");
  await expect(page.locator("#example")).toBeHidden();
  await page.goBack();
  await expect(page.locator("#load")).toBeHidden();
  await page.locator("#year").selectOption("2022");
  await page.locator("#industry").selectOption("C21");
  await page.locator("#producer").selectOption("EL");
  resolve();
  await expect(page.locator("#scope")).toHaveText("Pharmaceuticals · 2022");
  await expect(page.locator("#heading")).toHaveText("Greece");
  await page.goBack();
  await expect(page.locator("#heading")).toContainText("Average");
  await expect(page.locator("#scope")).toHaveText("Pharmaceuticals · 2022");
  expect(count).toBe(1);
});
test("stale and contradictory parameters cannot silently change the displayed edition", async ({
  page,
}) => {
  await page.goto(
    route + "?edition=2000&producer=AT&origin=AT&view=connections&sort=origin",
  );
  await expect(page.locator("#notice")).toContainText(
    /different edition.*unavailable/,
  );
  await expect(page.locator("#producer")).toHaveValue("AT");
  await expect(page.locator("#origin")).toHaveValue("");
  await page.locator("#reset").click();
  await expect(page.locator("#notice")).toBeHidden();
});

test("opening the comparison can recover a previously unavailable shared selection", async ({
  page,
}) => {
  await page.route(edition, (r) => r.abort(), { times: 1 });
  await page.goto(route + "?industry=C26&producer=EE&view=connections");
  await expect(page.locator("#retry")).toBeVisible();
  await page.locator("#industries summary").click();
  await expect(page.locator("#comparison-note")).toContainText("Estonia");
  await expect(page.locator("#view-tools")).toBeVisible();
  await expect(page.locator("#heading")).toHaveText("Estonia");
  await expect(page.locator("#industry")).toHaveValue("C26");
});
test("retrying a comparison returns focus to the disclosure", async ({
  page,
}) => {
  await page.route(edition, (r) => r.abort(), { times: 1 });
  await page.goto(route);
  const summary = page.locator("#industries summary");
  await summary.click();
  await page.locator("#compare-retry").press("Enter");
  await expect(page.locator("#comparison button")).toHaveCount(9);
  await expect(summary).toBeFocused();
});

test("country choices stay usable against a labelled fallback and survive retry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(edition, (r) => r.abort());
  await page.goto(route + "?producer=AT");
  await page.selectOption("#industry", "C26");
  await expect(page.locator("#retry")).toBeVisible();
  await page.selectOption("#producer", "ES");
  await expect(page.locator("#retry")).toBeVisible();
  await expect(page.locator("#heading")).toHaveText("Spain");
  await expect(page.locator("#direct")).toHaveText("€18.12");
  await expect(page.locator("#fallback")).toContainText(
    "Motor vehicles · 2024",
  );
  await page.selectOption("#pin", "AT");
  await expect(page.locator("#pin-direct")).toHaveText("€23.17");
  await expect(page.locator("#retry")).toBeVisible();
  await page.unroute(edition);
  await page.click("#retry");
  await expect(page.locator("#fallback")).toBeHidden();
  await expect(page.locator("#heading")).toHaveText("Spain / Austria");
  await expect(page.locator("#direct")).toHaveText("€36.55");
  await expect(page.locator("#pin-direct")).toHaveText("€42.92");
});

test("a delayed edition keeps the active account sort in focus", async ({
  page,
}) => {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(edition, async (route) => {
    await promise;
    await route.continue();
  });
  await page.goto(route);
  await page.selectOption("#industry", "C26");
  const sort = page.locator('[data-sort="home"]');
  await sort.press("Enter");
  await expect(sort).toBeFocused();
  resolve();
  await expect(page.locator("#fallback")).toBeHidden();
  await expect(page.locator("#scope")).toContainText("electronics");
  await expect(sort).toBeFocused();
});
