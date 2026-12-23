import { expect } from "@playwright/test";
import { test } from "./site";

const root = "are-we-there-yet/";
for (const [experiment, action, check] of [
  ["rewind", "rw-reveal", "27,569"],
  ["first-back-or-first-green", "race-wait", "4683 / 8197"],
  ["still-running", "still-wait", "+9.67"],
]) {
  test(
    experiment + " shares and exports the decision with its edition",
    async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "share", { value: undefined });
        Object.defineProperty(navigator, "clipboard", { value: undefined });
      });
      await page.goto(
        root + experiment + "/?edition=2000-01&decision=wait&reveal=1",
      );
      await expect(page.locator("#old-edition")).toBeVisible();
      await page.locator("#" + action).click();
      await expect(page.locator("#old-edition")).toBeHidden();
      await page.locator("#view-share").click();
      const link = await page.locator("#view-link").inputValue();
      expect(new URL(link).searchParams.get("edition")).toBe("2026-12");
      await page.goto(link);
      await expect(page.locator("#old-edition")).toBeHidden();
      for (const format of ["svg", "png"]) {
        const event = page.waitForEvent("download");
        await page.locator("#view-" + format).click();
        const file = await event;
        expect(file.suggestedFilename()).toBe(
          experiment + "-2026-12." + format,
        );
        const url = await page.locator("#view-download").getAttribute("href");
        if (format === "svg") {
          const svg = decodeURIComponent(url!.split(",").slice(1).join(","));
          expect(svg).toContain(check);
          expect(svg).toContain("2026-12");
          expect(svg).toContain("eberkut.github.io/dataviz");
        } else expect(url).toMatch(/^data:image\/png;base64,iVBOR/);
      }
    },
  );
}

test("intervals close to zero preserve the verdict on screen and in the image", async ({
  page,
}) => {
  for (const [elapsed, left, value] of [
    [25, 36, "−0.0047"],
    [4, 35, "+0.0034"],
  ] as const) {
    await page.goto(
      root +
        "still-running/?decision=restart&elapsed=" +
        elapsed +
        "&left=" +
        left,
    );
    await expect(page.locator(".still")).toContainText(value);
    const event = page.waitForEvent("download");
    await page.locator("#view-svg").click();
    await event;
    expect(
      decodeURIComponent(
        (await page.locator("#view-download").getAttribute("href"))!,
      ),
    ).toContain(value);
  }
});
