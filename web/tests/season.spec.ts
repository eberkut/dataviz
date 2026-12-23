import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Data } from "../src/projects/prices/schema";
import { openPrices, test } from "./site";

const data: Data = JSON.parse(readFileSync(".prepared/prices.json", "utf8"));

test("the month menu shows sample size before selection and offers a way out of empty months", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openPrices(page);
  const strawberries = data.series.find((series) => series.key === "fraise")!;
  const counts = Array<number>(12).fill(0);
  for (const [i, date] of data.weeks.entries()) {
    if (strawberries.values[i]!.includes(null)) continue;
    const index = Number(date.slice(5, 7)) - 1;
    counts[index] = counts[index]! + 1;
  }
  await page.locator("#produit").selectOption(strawberries.key);
  const menu = page.locator("#mois");
  const labels = await menu.locator("option").allTextContents();
  expect(labels.map((label) => Number(label.split(" · ")[1]))).toEqual(counts);
  const empty = counts.indexOf(0);
  if (empty < 0 || !counts.some(Boolean)) return;
  await menu.selectOption(String(empty + 1));
  const alternative = page.locator("#supported-month");
  await expect(alternative).toBeVisible();
  await expect(menu).toHaveValue(String(empty + 1));
  await alternative.click();
  const best = Math.max(...counts);
  await expect(menu).toHaveValue(String(counts.indexOf(best) + 1));
  await expect(page.locator("#count")).toHaveText(new RegExp("/" + best + "$"));
  await expect(page.locator("#produit")).toHaveValue(strawberries.key);
  await page.goBack();
  await expect(menu).toHaveValue(String(empty + 1));
  await expect(alternative).toBeFocused();
});

test("market links explain the independent weeks and restore the common basis on Back", async ({
  page,
}) => {
  await openPrices(page);
  const net = page.locator("#product-courgette-filet");
  await expect(net).toHaveAccessibleDescription("Semaines propres au format");
  const note = net.locator("..").locator("small").last();
  const period = await note.innerText();
  expect(period).toMatch(/année.*dernière comparaison le/);
  const basis = page.locator("#pack-basis");
  await expect(basis).toBeHidden();
  await net.click();
  await expect(basis).toBeVisible();
  await expect(page.locator("#month-6 small")).toHaveText(period);
  await expect(page.locator("#commun")).not.toBeChecked();
  await page.goBack();
  await expect(net).toBeFocused();
  await expect(page.locator("#commun")).toBeChecked();
  await expect(basis).toBeHidden();
  await page.goForward();
  await expect(basis).toBeVisible();
});
