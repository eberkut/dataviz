import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import type { Data } from "../src/projects/prices/schema";
import { openPrices, test, waitForPrices, prices } from "./site";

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
    await page.locator(".mobile-select").click();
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
    const overlap = june.filter(
      ({ loose, net }) =>
        loose[0]! <= loose[1]! + premium && net[0]! <= net[1]! + premium,
    ).length;
    await expect(page.locator("#overlap b")).toHaveText(
      overlap + "/" + june.length,
    );
    await expect(rows.first().locator("i.joined")).toHaveCount(overlap);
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
  const august = comparisonWeeks("08");
  test.skip(
    august.some((w) => !w.loose.includes(null)) ||
      !august.some((w) => !w.net.includes(null)),
    "August needs net prices only",
  );
  await openPrices(page);
  await page.locator("#mois").selectOption("8");
  const shortcut = page.locator("#independent");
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

test("the paired view keeps a common scale and budget across observed months", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("#paired summary").click();
  const compare = page.locator("#paired-month");
  const supported = Array.from({ length: 12 }, (_, i) => String(i + 1)).filter(
    (m) =>
      comparisonWeeks(m.padStart(2, "0")).some(
        (w) => !w.loose.includes(null) && !w.net.includes(null),
      ),
  );
  expect(
    await compare
      .locator("option")
      .evaluateAll((options) =>
        options.map((option) => option.getAttribute("value")),
      ),
  ).toEqual(supported);
  const target = supported.find((m) => m !== "6");
  if (!target) {
    await expect(compare).toBeHidden();
    return;
  }
  const common = comparisonWeeks(target.padStart(2, "0")).filter(
    (w) => !w.loose.includes(null) && !w.net.includes(null),
  );
  const axis = page.locator("#pairs .axis b");
  const scale = await axis.allTextContents();
  await page.locator("#prime").fill("25");
  await page.locator("#week").selectOption("2026-06-04");
  const marks = page.locator(".budget-row i.chosen");
  await expect(marks).toHaveCount(2);
  await compare.selectOption(target);
  await expect(marks).toHaveCount(0);
  const overlap = common.filter(
    ({ loose, net }) => loose[0]! <= loose[1]! + 25 && net[0]! <= net[1]! + 25,
  ).length;
  await expect(page.locator("#overlap b")).toHaveText(
    overlap + "/" + common.length,
  );
  await expect(page.locator(".budget-row i.joined")).toHaveCount(overlap * 2);
  await expect(axis).toHaveText(scale);
  await expect(page.locator("#mois")).toHaveValue(target);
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

test("a shared month defers the other calendars until the annual view opens", async ({
  page,
}) => {
  await page.goto(prices.slug + "?marche=6");
  await waitForPrices(page);
  const drawn = page.locator("#harvest defs g path[d]");
  await expect(drawn).toHaveCount(
    2 * (await page.locator(".highlights a").count()),
  );
  await page.locator("#harvest-month").selectOption("0");
  await expect(drawn).toHaveCount(2 * data.series.length);
});

test("the catalogue covers every series without pooling packaging or dropping zeroes", async ({
  page,
}) => {
  await page.goto(prices.slug);
  await waitForPrices(page);
  await expect(page.locator(".explorer")).toBeHidden();
  await expect(page.locator(".crop")).toHaveCount(data.series.length);
  await expect(page.locator("#catalogue")).toBeHidden();
  await expect(page.locator("#figures")).toBeHidden();
  const examples = page.locator(".highlights a");
  expect(await examples.count()).toBeGreaterThanOrEqual(3);
  expect(await examples.count()).toBeLessThanOrEqual(4);
  await page.locator("#catalogue-panel summary").click();
  await expect(page.locator("#harvest defs g path[d]")).toHaveCount(
    2 * data.series.length,
  );
  const expected = (month?: number) =>
    Object.fromEntries(
      data.series.map(({ key, values }) => {
        const quotes = values.filter(
          (pair, i) =>
            !pair.includes(null) &&
            (!month || Number(data.weeks[i]!.slice(5, 7)) === month),
        );
        return [
          key,
          quotes.length
            ? quotes.filter(([fr, other]) => fr! <= other!).length +
              "/" +
              quotes.length
            : "—",
        ];
      }),
    );
  const counts = () =>
    page
      .locator(".crop")
      .evaluateAll((items) =>
        Object.fromEntries(
          items.map((item) => [
            item.getAttribute("data-key"),
            item.querySelector(".monthly-count")!.textContent,
          ]),
        ),
      );
  expect(await counts()).toEqual(expected());
  for (const month of [9, 6]) {
    await page.locator("#harvest-month").selectOption(String(month));
    expect(await counts()).toEqual(expected(month));
  }
  await page.goBack();
  await expect(page.locator("#harvest-month")).toHaveValue("9");
  await page.locator("#crop-framboise").click();
  await waitForPrices(page);
  await expect(page.locator("#produit")).toHaveValue("framboise");
  await expect(page.locator("#mois")).toHaveValue("9");
  await expect(page.locator("#count")).toHaveText(expected(9).framboise);
  await page.goBack();
  await expect(page.locator("#harvest-month")).toHaveValue("9");
  await page.locator("#harvest-month").selectOption("0");
  expect(await counts()).toEqual(expected());
  await page.locator("#figures-panel summary").click();
  await page
    .locator(
      '#figures a[href*="produit=courgette&mois=6"][href*="format=filet"]',
    )
    .click();
  await expect(page.locator("#commun")).not.toBeChecked();
  await expect(page.locator("#count")).toHaveText(
    expected(6)["courgette-filet"],
  );
  await page.locator("#season-month").selectOption("7");
  await expect(page.locator("#mois")).toHaveValue("7");
});

test("Back reopens the annual catalogue or table at the chosen product", async ({
  page,
}) => {
  await page.goto(prices.slug);
  for (const [panel, selector] of [
    ["catalogue", "#crop-framboise"],
    ["figures", '#figures [data-key="framboise"]'],
  ] as const) {
    await waitForPrices(page);
    await page.locator(`#${panel}-panel summary`).click();
    const link = page.locator(selector).first();
    await link.click();
    await expect(page).toHaveURL(/produit=framboise/);
    await waitForPrices(page);
    await page.goBack();
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
  }
});

test("the product picker opens any format without first expanding the catalogue", async ({
  page,
}) => {
  await page.goto(prices.slug);
  await waitForPrices(page);
  const picker = page.locator("#crop-picker");
  await expect(picker.locator("optgroup option")).toHaveCount(
    data.series.length,
  );
  await picker.selectOption("courgette-filet");
  await page.locator("#choose-crop button").click();
  await waitForPrices(page);
  await expect(page.locator("#produit")).toHaveValue("courgette");
  await expect(page.locator("[name=format][value=filet]")).toBeChecked();
  await expect(page.locator("#commun")).not.toBeChecked();
  await expect(page).toHaveURL(/sha256=[a-f0-9]{64}/);
});

test("shared catalogue and table anchors reveal their targets", async ({
  page,
}) => {
  for (const id of ["figures", "catalogue", "fruits"]) {
    await page.goto(prices.slug + "#" + id);
    await waitForPrices(page);
    await expect(page.locator("#" + id)).toBeVisible();
  }
});

test("a budget change updates the existing independent market rows and links", async ({
  page,
}) => {
  await openPrices(page);
  const net = page.locator("#product-courgette-filet");
  const row = await net.evaluateHandle((link) => link.closest("tr")!);
  await page.locator("#sort").selectOption("share");
  await page.locator("#prime").fill("25");
  await expect(net).toHaveAttribute(
    "href",
    /prime=0\.25.*tri=share.*format=filet&commun=0/,
  );
  expect(
    await net.evaluate(
      (link, original) => link.closest("tr") === original,
      row,
    ),
  ).toBe(true);
  const expected = await net
    .locator("xpath=ancestor::tr/td[last()]")
    .innerText();
  await net.click();
  await expect(page.locator("#count")).toHaveText(expected);
  await expect(page.locator("#prime")).toHaveValue("25");
  await expect(net).toHaveAttribute("aria-current", "true");
});
