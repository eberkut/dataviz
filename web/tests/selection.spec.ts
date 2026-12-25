import { fixtureTest } from "./prepared";
import { expect } from "@playwright/test";
import { openPrices, prices, test, waitForPrices } from "./site";

test("a pinned Thursday follows the format, history and shared link", async ({
  page,
  context,
  browserName,
}) => {
  await openPrices(page);
  const inspection = page.locator("#inspection");
  await expect(inspection).toBeEmpty();
  const cell = page.locator('#wheel path[data-date="2023-06-15"]');
  if (browserName === "webkit") await cell.tap();
  else await cell.click();
  await expect(inspection).toContainText("15/06/2023");
  await page.locator(".switch label").last().click();
  await expect(inspection).toContainText("15/06/2023", { timeout: 1000 });
  await expect(inspection).toContainText("filet");
  await page.reload();
  await waitForPrices(page);
  await expect(inspection).toContainText("15/06/2023");
  await expect(cell).toHaveClass(/chosen/);
  await page.goBack();
  await expect(inspection).toContainText("vrac");
  await page.goForward();
  await expect(inspection).toContainText("filet");
  await page.locator("#week").selectOption("2026-06-04");
  await expect(inspection).toContainText("04/06/2026");
  await page.locator("#timeline .chosen").press("ArrowRight");
  await expect(inspection).toContainText("11/06/2026");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    const slider = document.querySelector<HTMLInputElement>("#prime")!;
    slider.value = "25";
    slider.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>("#share")!.click();
  });
  const url = await page.locator("#link").inputValue();
  const tab = await context.newPage();
  await tab.goto(url);
  await waitForPrices(tab);
  await expect(tab.locator("#inspection")).toHaveText(
    (await inspection.textContent())!,
  );
  await expect(tab.locator("#prime")).toHaveValue("25");
  const old = new URL(url);
  old.searchParams.set("edition", "2020-W01");
  await tab.goto(old.href);
  await expect(tab.locator("#unavailable")).toBeVisible();
  await expect(tab.locator("#inspection")).toContainText("11/06/2026");
  await tab.close();
  await page.locator("#mois").selectOption("7");
  await expect(inspection).toBeEmpty();
  await expect(page.locator("#wheel .chosen")).toHaveCount(0);
  await page.locator("#reset").click();
  await expect(inspection).toBeEmpty();
});

fixtureTest(
  "the paired plot and weekly table select the same Thursday",
  async ({ page }) => {
    await openPrices(page);
    await page.setViewportSize({ width: 320, height: 820 });
    await expect(page.locator(".shortcuts a").first()).toBeInViewport();
    await page.locator("#paired summary").click();
    const plot = page.locator("#pairs");
    await expect(plot.locator("button")).toHaveCount(17);
    await expect(page.locator("#paired-facts dd")).toHaveText([
      "17/17",
      "13/17",
      "4/17",
    ]);
    const selected = plot.locator('[data-date="2026-06-04"]');
    await selected.click();
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#focus tbody td")).toHaveText([
      "2,34",
      "2,51",
      "-0,17",
      "2,08",
      "1,89",
      "+0,19",
    ]);
    await expect(page.locator("#focus p")).toContainText("0,26 €/kg de moins");
    const positions = () =>
      selected
        .locator("b")
        .evaluateAll((dots) =>
          dots.map((dot) => dot.getBoundingClientRect().x),
        );
    const before = await positions();
    await page.locator("#prime").press("End");
    expect(await positions()).toEqual(before);
    await expect(page.locator("#paired-limit")).toContainText("dépasse tous");
    await page.locator("#weekly summary").click();
    await page.locator('#weeks [data-date="2023-06-15"] button').click();
    await expect(page.locator("#pairs .chosen")).toHaveAttribute(
      "data-date",
      "2023-06-15",
    );
    await expect(page.locator("#inspection")).toContainText("15/06/2023");
    await page.goBack();
    await expect(selected).toHaveAttribute("aria-pressed", "true");
    await page.locator("#commun").uncheck();
    await expect(page.locator("#paired")).toBeHidden();
    await expect(page.locator("#focus table")).toHaveCount(0);
  },
);

test("the gap scale stays legible in months with one-sided spreads", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await openPrices(page);
  await page.locator("#paired summary").click();
  for (const month of ["6", "5", "7"]) {
    await page.locator("#mois").selectOption(month);
    if (await page.locator("#paired").isHidden()) continue;
    const ticks = await page.locator("#pairs .axis b").evaluateAll((nodes) =>
      nodes.map((node) => {
        const { left, right } = node.getBoundingClientRect();
        return { left, right };
      }),
    );
    expect(ticks).toHaveLength(3);
    expect(ticks[0]!.right).toBeLessThan(ticks[1]!.left);
    expect(ticks[1]!.right).toBeLessThan(ticks[2]!.left);
  }
});

test("sliding through an empty result does not repeat the announcement", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("#mois").selectOption("8");
  test.skip(
    (await page.locator("#count").textContent()) !== "—",
    "The selected month has comparisons",
  );
  expect(
    await page.locator("#summary").evaluate((summary) => {
      const observer = new MutationObserver(() => {});
      observer.observe(summary, { childList: true });
      const slider = document.querySelector<HTMLInputElement>("#prime")!;
      slider.value = "25";
      slider.dispatchEvent(new Event("input"));
      return observer.takeRecords().length;
    }),
  ).toBe(0);
});

test("the selected row reveals all four prices in place on a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 690 });
  await openPrices(page);
  await page.locator("#paired summary").click();
  const plot = page.locator("#pairs");
  const row = plot.locator('button[data-date="2026-06-04"]');
  await expect(row).toHaveAccessibleName(
    /Semaine du 04 juin 2026.*Vrac [+-]?\d+ centimes? par kilo.*Filet [+-]?\d+ centimes? par kilo/,
  );
  await row.focus();
  await row.press("Enter");
  await expect(row).toBeFocused();
  const detail = plot.locator(".pair-detail");
  await expect(detail).toBeInViewport({ ratio: 0.99 });
  await expect(detail.locator("tbody td")).toHaveText(
    await page.locator("#focus tbody td").allTextContents(),
  );
  await expect(plot.locator(".axis")).toBeInViewport();
  await plot.locator('button[data-date="2026-06-11"]').click();
  await expect(detail.locator("caption")).toContainText("11/06/2026");
  await expect(detail).toBeInViewport({ ratio: 0.99 });
  await expect(plot.locator("[aria-pressed=true]")).toHaveCount(1);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await row.click();
  await expect(row).toBeInViewport();
  await expect(detail.locator("caption")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("rejected dates explain the automatic week and offer a clean URL", async ({
  page,
}) => {
  for (const date of ["2099-12-24", "2023-06-15"]) {
    await page.goto(prices.slug + "?mois=12&jeudi=" + date + "&tri=name");
    await waitForPrices(page);
    const warning = page.locator("#invalid-week");
    await expect(warning).toBeVisible();
    await expect(page.locator("#unavailable")).toBeHidden();
    await expect(page.locator("#inspection")).toBeEmpty();
    await expect(page.locator("#wheel .chosen")).toHaveCount(0);
    await warning.locator("a").click();
    await expect(warning).toBeHidden();
    await expect(page).not.toHaveURL(/jeudi=/);
    await expect(page).toHaveURL(/mois=12.*tri=name/);
    await expect(page.locator("#story")).toBeFocused();
  }
});

test("an adjusted product, month and budget offer a corrected link", async ({
  page,
}) => {
  await page.goto(prices.slug + "?produit=absent&mois=13&prime=0.16");
  await waitForPrices(page);
  const warning = page.locator("#invalid-options");
  await expect(warning).toBeVisible();
  await expect(page.locator("#produit")).toHaveValue("courgette");
  await expect(page.locator("#mois")).toHaveValue("6");
  await expect(page.locator("#prime")).toHaveValue("15");
  await warning.locator("a").click();
  await expect(warning).toBeHidden();
  await expect(page).toHaveURL(/produit=courgette&mois=6&prime=0\.15/);
  await page.reload();
  await waitForPrices(page);
  await expect(warning).toBeHidden();
});
