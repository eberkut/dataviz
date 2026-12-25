import { fixtureTest, productionTest } from "./prepared";
import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Data } from "../src/projects/prices/schema";
import { openPrices, test } from "./site";

async function readCard(page: Page) {
  const downloaded = page.waitForEvent("download");
  await page.locator("#svg").click();
  const file = await downloaded;
  return page.evaluate(
    (source) => {
      const svg = new DOMParser().parseFromString(source, "image/svg+xml");
      return {
        selected: svg
          .querySelector("#wheel .chosen")
          ?.getAttribute("data-date"),
        labels: Array.from(
          svg.querySelectorAll("text"),
          (node) => node.textContent,
        ).join(" "),
        description: svg.querySelector("desc")?.textContent,
      };
    },
    readFileSync(await file.path(), "utf8"),
  );
}

async function openApprovedPrices(page: Page): Promise<Data> {
  await openPrices(page);
  return JSON.parse(readFileSync("../data/prices/prices.json", "utf8"));
}

productionTest(
  "the plot, weekly detail and SVG agree with the approved June prices",
  async ({ page }) => {
    const data = await openApprovedPrices(page);
    const formats = ["courgette-vrac", "courgette-filet"].map(
      (key) => data.series.find((series) => series.key === key)!.values,
    );
    const index = data.weeks.findLastIndex(
      (week, i) =>
        week.slice(5, 7) === "06" &&
        formats.every((values) => !values[i]!.includes(null)),
    );
    expect(index).toBeGreaterThanOrEqual(0);
    const date = data.weeks[index]!;
    await page.locator("#paired summary").click();
    const row = page.locator(`#pairs button[data-date="${date}"]`);
    await row.click();
    await expect(row).toHaveAttribute("aria-pressed", "true");
    expect(new URL(page.url()).searchParams.get("jeudi")).toBe(date);
    const card = await readCard(page);
    expect(card.selected).toBe(date);
    const exception = (await page.locator("#exception").innerText()).replaceAll(
      "\u00a0",
      " ",
    );
    if (exception) {
      expect(exception).toMatch(/^En vrac, /);
      expect(card.labels).toContain(exception);
      expect(card.description).toContain(exception);
    }
    expect(card.labels).toContain("Une colonne par semaine commune");
    const overlap =
      "Les deux formats dans le budget · " +
      (await page.locator("#overlap b").innerText());
    expect(card.labels).toContain(overlap);
    expect(card.description).toContain(overlap);
    for (const count of await page.locator(".budget-row b").allTextContents())
      expect(card.labels).toContain(count);
    expect(card.labels).toContain(date.split("-").reverse().join("/"));
    expect(card.labels).toContain(
      "Le jeudi sert de repère pour les prix moyens de la semaine.",
    );

    const amount = (cents: number) =>
      (cents / 100).toFixed(2).replace(".", ",");
    for (const [i, values] of formats.entries()) {
      const [france, imported] = values[index]!;
      const gap = france! - imported!;
      const sign = gap > 0 ? "+" : "";
      const numbers = [amount(france!), amount(imported!), sign + amount(gap)];
      await expect(row.locator("data").nth(i)).toHaveText(sign + gap);
      await expect(
        page.locator("#focus tbody tr").nth(i).locator("td"),
      ).toHaveText(numbers);
      const label = i === 0 ? "En vrac" : "En filet de 1 kg";
      expect(card.labels).toContain(
        label + " " + numbers.join(" €/kg ") + " €/kg",
      );
    }
  },
);

productionTest(
  "independent July exports date the evidence for both formats",
  async ({ page }) => {
    const data = await openApprovedPrices(page);
    await page.locator("#mois").selectOption("7");
    await page.locator(".switch label").last().click();
    await page.locator("#commun").uncheck();
    const card = await readCard(page);
    expect(card.labels).not.toContain("Une colonne par semaine commune");
    expect(card.labels).not.toContain("Autre format incomplet");
    for (const pack of ["vrac", "filet"]) {
      const series = data.series.find((s) => s.key === "courgette-" + pack)!;
      const last = data.weeks.findLast(
        (week, i) =>
          week.slice(5, 7) === "07" && !series.values[i]!.includes(null),
      );
      expect(last).toBeDefined();
      const period = new RegExp(`En ${pack}[^.]*${last!.slice(0, 4)}`);
      await expect(page.locator("#basis")).toContainText(period);
      expect(card.labels).toMatch(period);
      expect(card.description).toMatch(period);
    }
  },
);

fixtureTest(
  "the exported comparison follows the selected date and week basis",
  async ({ page }) => {
    await openPrices(page);
    const automatic = await readCard(page);
    expect(automatic.selected).toBeUndefined();
    expect(automatic.labels).not.toContain("France − hors France");
    await page.locator("#week").selectOption("2026-06-04");
    await page.locator(".switch label").last().click();
    await page.reload();
    await expect(page.locator("#week")).toHaveValue("2026-06-04");
    const paired = await readCard(page);
    expect(paired.selected).toBe("2026-06-04");
    expect(paired.labels).toContain(
      "En vrac 2,34 €/kg 2,51 €/kg -0,17 €/kg En filet de 1 kg 2,08 €/kg 1,89 €/kg +0,19 €/kg",
    );
    expect(paired.description).toMatch(/04\/06\/2026.*-0,17.*\+0,19/);
    await page.locator("#week").selectOption("2021-06-03");
    const missing = await readCard(page);
    expect(missing.labels).toContain(
      "En filet de 1 kg prix absent 1,54 €/kg —",
    );
    await page.locator("#commun").uncheck();
    const independent = await readCard(page);
    expect(independent.labels).toContain("Semaines propres à chaque format");
    expect(independent.labels).not.toContain("1,87 €/kg");
    expect(independent.labels).toContain(
      "En filet de 1 kg prix absent 1,54 €/kg —",
    );
  },
);

test("a failed PNG leaves the SVG and weekly table available", async ({
  page,
}) => {
  await openPrices(page);
  await page.evaluate(() => {
    HTMLImageElement.prototype.decode = () =>
      Promise.reject(new Error("Decoder unavailable"));
  });
  await page.locator("#export").click();
  await expect(page.locator("#notice")).toContainText("tableau");
  await expect(page.locator("#download")).toBeHidden();
  await page.locator("#weekly summary").click();
  await expect(page.locator("#weeks")).toBeVisible();
  expect((await readCard(page)).labels).toContain("FranceAgriMer");
  await expect(page.locator("#download")).toBeVisible();
});
