import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { openPrices, test } from "./site";

test("rapid slider changes preserve the comparison and its export", async ({
  page,
}) => {
  await openPrices(page);
  const slider = page.locator("#prime");
  await slider.focus();
  for (const [direction, steps] of [
    ["ArrowRight", 40],
    ["ArrowLeft", 40],
    ["ArrowRight", 30],
  ] as const) {
    for (let i = 0; i < steps; i++) await page.keyboard.press(direction);
  }
  await expect(slider).toHaveValue("150");
  await expect(page.locator("#amount")).toHaveText("1,50 €/kg");
  await page.locator("#produit").selectOption("aubergine");
  await expect(page).toHaveURL(/produit=aubergine.*prime=1\.50/);
  const answer = await page.locator("#count").textContent();
  await expect(page.locator("#story")).toContainText("Aubergine");
  const download = page.waitForEvent("download");
  await page.locator("#svg").click();
  const file = await download;
  const image = await page.evaluate(
    (source) => {
      const xml = new DOMParser().parseFromString(source, "image/svg+xml");
      return [
        xml.querySelector("title")?.textContent,
        xml.querySelector("#count")?.textContent,
      ];
    },
    readFileSync(await file.path(), "utf8"),
  );
  expect(image).toEqual([expect.stringContaining("Aubergine"), answer]);
  await page.goBack();
  await expect(page.locator("#produit")).toHaveValue("courgette");
  await expect(slider).toHaveValue("150");
});

test("history write failures never interrupt rendering or revive an older selection", async ({
  page,
}) => {
  await openPrices(page);
  await page.evaluate(() => {
    const push = history.pushState.bind(history);
    let rejected = false;
    history.pushState = (...args) => {
      if (String(args[2]).includes("produit=aubergine") || !rejected) {
        rejected = String(args[2]).includes("produit=fraise");
        throw new DOMException("History rate limit", "SecurityError");
      }
      push(...args);
    };
  });
  await page.locator("#produit").selectOption("aubergine");
  await expect(page.locator("#story")).toContainText("Aubergine");
  await page.locator("#produit").selectOption("fraise");
  await expect(page.locator("#story")).toContainText("Fraise");
  await expect(page).toHaveURL(/produit=fraise/);
  await page.goBack();
  await expect(page.locator("#produit")).toHaveValue("courgette");
  await page.goForward();
  await expect(page.locator("#produit")).toHaveValue("fraise");
});

test("premium limits leave browser history intact", async ({ page }) => {
  await openPrices(page);
  const before = await page.evaluate(() => history.length);
  await page.locator("#less").click();
  await page.locator("#prime").press("End");
  await page.locator("#more").click();
  await expect(page).toHaveURL(/prime=2\.00/);
  expect(await page.evaluate(() => history.length)).toBe(before);
});

for (const [name, trigger, destination] of [
  ["month", '#annual button[data-month="8"]', "#story"],
  ["product", '#products a[href*="produit=aubergine&"]', "#story"],
  ["market", '.shortcuts a[href="#season"]', "#season"],
  ["weekly prices", ".readout a", "#weekly-detail"],
  ["sources", '.origin a[href="#sources"]', "#sources summary"],
]) {
  test("history restores keyboard position for " + name, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 720 });
    await openPrices(page);
    const origin = page.locator(trigger);
    await origin.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(destination)).toBeFocused();
    await page.goBack();
    await expect(origin).toBeFocused();
    await expect(origin).toBeInViewport();
    await page.goForward();
    await expect(page.locator(destination)).toBeFocused();
  });
}
