import { expect } from "@playwright/test";
import { openPrices, test, waitForPrices } from "./site";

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

test("the paired plot and weekly table select the same Thursday", async ({
  page,
}) => {
  await openPrices(page);
  test.skip(
    !(await page.locator(".watermark").count()),
    "Frozen June observations",
  );
  await page.setViewportSize({ width: 320, height: 820 });
  await expect(page.locator(".shortcuts a").first()).toBeInViewport();
  await page.locator("#paired summary").click();
  const plot = page.locator("#pairs");
  await expect(plot.locator("button")).toHaveCount(17);
  await expect(page.locator("#paired-facts")).toContainText(
    /17 jeudis.*17 fois.*13 fois.*4 fois/,
  );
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
      .evaluateAll((dots) => dots.map((dot) => dot.getBoundingClientRect().x));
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
});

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
