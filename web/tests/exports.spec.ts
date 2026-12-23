import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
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

test("the exported comparison follows the selected date and week basis", async ({
  page,
}) => {
  await openPrices(page);
  test.skip(!(await page.locator(".watermark").count()), "Frozen June prices");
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
  expect(missing.labels).toContain("En filet de 1 kg prix absent 1,54 €/kg —");
  await page.locator("#commun").uncheck();
  const independent = await readCard(page);
  expect(independent.labels).toContain("Semaines propres à chaque format");
  expect(independent.labels).not.toContain("1,87 €/kg");
  expect(independent.labels).toContain(
    "En filet de 1 kg prix absent 1,54 €/kg —",
  );
});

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
