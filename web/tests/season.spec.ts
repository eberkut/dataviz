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

for (const [width, scale] of [
  [320, 100],
  [390, 100],
  [320, 200],
] as const) {
  test(`the product shortcut keeps coverage and recovery in view at ${width}px with ${scale}% text`, async ({
    page,
  }) => {
    const bio = data.series.find((s) => s.key === "courgette-bio")!;
    const december = data.weeks.filter(
      (date, i) => date.slice(5, 7) === "12" && !bio.values[i]!.includes(null),
    );
    test.skip(!december.length, "Needs December organic courgette prices");
    await page.setViewportSize({ width, height: 844 });
    await openPrices(page);
    if (scale !== 100)
      await page.addStyleTag({
        content: `html {font-size:${scale}% !important}`,
      });
    await page.locator('.shortcuts a[href="#produit"]').click();
    const product = page.locator("#produit");
    const month = page.locator("#mois");
    const coverage = page.locator("#local-basis");
    const result = page.locator("#budget-count");
    const recovery = page.locator("#local-recovery");
    await expect(product).toBeFocused();
    await product.selectOption("courgette-bio");
    await expect(product).toBeFocused();
    await expect(product).toBeInViewport();
    await page.keyboard.press("Tab");
    await expect(month).toBeFocused();
    await month.selectOption("12");
    await expect(month).toBeFocused();
    await expect(result).toContainText("sur " + december.length);
    await expect(coverage).toHaveText(await page.locator("#basis").innerText());
    await expect(coverage).toContainText(december.at(-1)!.slice(0, 4));
    await expect(month).toHaveAccessibleDescription(await coverage.innerText());
    for (const item of [month, result, coverage])
      await expect(item).toBeInViewport({ ratio: 0.99 });
    await month.selectOption("8");
    if (
      data.weeks.some(
        (date, i) =>
          date.slice(5, 7) === "08" && !bio.values[i]!.includes(null),
      )
    )
      return;
    await expect(page.locator("#supported-month")).toBeVisible();
    await expect(month).toBeFocused();
    await expect(result).toContainText("Aucune semaine");
    await expect(coverage).toHaveText(await page.locator("#basis").innerText());
    await expect(recovery).toHaveText(
      await page.locator("#supported-month").innerText(),
    );
    for (const item of [month, result, coverage, recovery])
      await expect(item).toBeInViewport({ ratio: 0.99 });
    await recovery.click();
    await expect(page.locator("#story")).toBeFocused();
    await page.goBack();
    await expect(recovery).toBeFocused();
  });
}

test("market links explain the independent weeks and restore the common basis on Back", async ({
  page,
}) => {
  await openPrices(page);
  const net = page.locator("#product-courgette-filet");
  await expect(net).toHaveAccessibleDescription("Semaines propres au format");
  const note = net.locator("..").locator("small").last();
  const period = await note.innerText();
  expect(period).toMatch(/année.*dernière comparaison · semaine du/);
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

function comparisonWeeks(month: string) {
  const values = (pack: string) =>
    data.series.find((series) => series.key === "courgette-" + pack)!.values;
  const loose = values("vrac");
  const net = values("filet");
  return data.weeks.flatMap((week, i) => {
    if (week.slice(5, 7) !== month) return [];
    return [{ loose: loose[i]!, net: net[i]! }];
  });
}

test("the two opening rows align common weeks and follow the mobile slider", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPrices(page);
  const june = comparisonWeeks("06").filter(
    ({ loose, net }) => !loose.includes(null) && !net.includes(null),
  );
  const rows = page.locator(".budget-row");
  await expect(page.locator(".legend .within")).toBeHidden();
  for (const premium of [0, 5]) {
    if (premium) await page.locator("#more").click();
    for (const [index, pack] of (["loose", "net"] as const).entries()) {
      const expected = june.map(
        (week) => week[pack][0]! <= week[pack][1]! + premium,
      );
      const row = rows.nth(index);
      expect(
        await row
          .locator("i")
          .evaluateAll((cells) =>
            cells.map((cell) => cell.classList.contains("met")),
          ),
      ).toEqual(expected);
      const count = expected.filter(Boolean).length + "/" + june.length;
      await expect(row.locator("b")).toHaveText(count);
      await expect(page.locator("#budget-count")).toContainText(count);
    }
  }
  await expect(page.locator(".legend .within")).toBeVisible();
  await page.locator("#see-gaps").click();
  await expect(page.locator("#paired-period")).toBeFocused();
  await page.goBack();
  await expect(page.locator("#see-gaps")).toBeFocused();
  await page.reload();
  await page.goForward();
  await expect(page.locator("#paired-period")).toBeFocused();
  await expect(page.locator("#paired-period")).toBeInViewport();
  await page.locator("#reset").click();
  await page.goBack();
  await expect(page.locator("#paired-period")).toBeFocused();
  await page.locator("#commun").uncheck();
  await expect(page.locator(".legend .excluded")).toBeHidden();
  await expect(page.locator("#budget-pairs")).toBeHidden();
});

test("the alternative format keeps the current market order through history", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("#mois").selectOption("8");
  const shortcut = page.locator("#independent");
  const august = comparisonWeeks("08");
  test.skip(
    august.some((w) => !w.loose.includes(null)) ||
      !august.some((w) => !w.net.includes(null)),
    "August needs net prices only",
  );
  await expect(shortcut).toBeVisible();
  const sort = page.locator("#sort");
  for (const choice of ["name", "share"]) {
    await sort.selectOption(choice);
    await shortcut.click();
    await expect(sort).toHaveValue(choice);
    await expect(page).toHaveURL(new RegExp("tri=" + choice));
    await expect(page.locator("#commun")).not.toBeChecked();
    await page.goBack();
    await expect(shortcut).toBeFocused();
    await expect(sort).toHaveValue(choice);
    await page.goForward();
    await expect(sort).toHaveValue(choice);
    await page.goBack();
  }
});

test("the seasonal shortcut compares October at the same premium", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("#paired summary").click();
  const compare = page.locator("#compare-month");
  const common = comparisonWeeks("10").filter(
    (w) => !w.loose.includes(null) && !w.net.includes(null),
  );
  test.skip(!common.length, "No shared October weeks");
  await expect(compare).toBeVisible();
  const axis = page.locator("#pairs .axis b");
  const scale = await axis.allTextContents();
  const wins = common.map(({ loose, net }) => [
    loose[0]! <= loose[1]!,
    net[0]! <= net[1]!,
  ]);
  const sameTotal =
    wins.filter(([a]) => a).length === wins.filter(([, b]) => b).length;
  if (sameTotal && wins.some(([a, b]) => a !== b)) {
    await expect(compare).toContainText("Les mêmes semaines ?");
    await compare.click();
    await expect(axis).toHaveText(scale);
    await expect(page.locator("#paired-limit")).toContainText(
      "Les deux formats · " +
        wins.filter(([a, b]) => a && b).length +
        "/" +
        common.length,
    );
    await page.goBack();
    await expect(compare).toBeFocused();
  }
  await page.locator("#prime").fill("25");
  await page.locator("#week").selectOption("2026-06-04");
  const marks = page.locator(".budget-row i.chosen");
  await expect(marks).toHaveCount(2);
  await compare.click();
  await expect(marks).toHaveCount(0);
  await expect(axis).toHaveText(scale);
  await expect(page.locator("#paired-period")).toBeFocused();
  await expect(page.locator("#mois")).toHaveValue("10");
  await expect(page.locator("#prime")).toHaveValue("25");
  for (const pack of ["loose", "net"] as const) {
    const count = common.filter((w) => w[pack][0]! <= w[pack][1]! + 25).length;
    await expect(page.locator("#paired-limit")).toContainText(
      (pack === "loose" ? "vrac " : "filet ") + count + "/" + common.length,
    );
  }
  await expect(page.locator("#inspection")).toBeEmpty();
  await page.goBack();
  await expect(compare).toBeFocused();
  await expect(page.locator("#week")).toHaveValue("2026-06-04");
  await expect(marks).toHaveCount(2);
});

test("the next premium includes new weeks and Back restores the original budget", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("#commun").uncheck();
  const next = page.locator("#next-budget");
  await expect(next).toBeVisible();
  const count = page.locator("#count");
  await expect(count).toHaveText("17/18");
  await next.click();
  await expect(page.locator("#prime")).toBeFocused();
  await expect(page.locator("#prime")).toHaveValue("5");
  await expect(count).toHaveText("18/18");
  await page.goBack();
  await expect(page.locator("#prime")).toHaveValue("0");
  await expect(count).toHaveText("17/18");
  await expect(next).toBeFocused();
});
