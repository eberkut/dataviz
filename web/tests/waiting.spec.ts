import { expect } from "@playwright/test";
import { blockedScripts, test } from "./site";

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
          expect(svg).toContain(await page.locator("h1").innerText());
          expect(svg).toContain(check);
          expect(svg).toContain("2026-12");
          expect(svg).toContain("eberkut.github.io/dataviz");
          const clipped = await page.evaluate((source) => {
            const chart = new DOMParser().parseFromString(
              source,
              "image/svg+xml",
            ).documentElement;
            document.body.append(chart);
            const frame = chart.getBoundingClientRect();
            const overflow = Array.from(chart.querySelectorAll("text"))
              .filter((label) => {
                const box = label.getBoundingClientRect();
                return (
                  box.left < frame.left ||
                  box.right > frame.right ||
                  box.top < frame.top ||
                  box.bottom > frame.bottom
                );
              })
              .map((label) => label.textContent);
            chart.remove();
            return overflow;
          }, svg);
          expect(clipped).toEqual([]);
        } else {
          const pixels = await page.evaluate(async (src) => {
            const image = new Image();
            image.src = src;
            await image.decode();
            const canvas = document.createElement("canvas");
            // Sample at native resolution. Every default reveal has a green
            // passing lane or a green region inside the plot.
            canvas.width = 660;
            canvas.height = 300;
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(image, -180, -240);
            const plot = ctx.getImageData(0, 0, 660, 300).data;
            let green = 0;
            for (let i = 0; i < plot.length; i += 4)
              if (plot[i + 1] > plot[i] + 30 && plot[i + 3] === 255) green++;
            return { width: image.naturalWidth, green };
          }, url!);
          expect(pixels.width).toBe(1200);
          expect(pixels.green).toBeGreaterThan(1000);
        }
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

test("the rendered guide keeps source names and licenses separate", async ({
  page,
}) => {
  await page.goto(root);
  const credits = page.locator("#sources");
  await expect(credits).toContainText(
    "from Termination Lag by Cim, Topcu and Kandemir (CC BY 4.0)",
  );
  await expect(credits).toContainText(
    "recordings of Terminal-Bench 2.0 (Apache 2.0)",
  );
});

for (const [path, query, result, answer] of [
  ["rewind", "step=40&framework=openHands&reveal=1", "rw-result", "219 pass"],
  [
    "first-back-or-first-green",
    "case=8&delay=5&decision=wait",
    "race-context",
    "0 passed in time",
  ],
  [
    "still-running",
    "elapsed=10&left=30&decision=restart",
    "still-difference",
    "−0.32",
  ],
] as const) {
  test(
    path + " labels the example and retries the original shared view",
    async ({ page }) => {
      const url = root + path + "/?edition=2026-12&" + query;
      let resume!: () => void;
      const pending = new Promise<void>((resolve) => {
        resume = resolve;
      });
      await page.route("**/*.js", async (route) => {
        blockedScripts.add(route.request());
        await pending;
        await route.abort();
      });
      await page.goto(url, { waitUntil: "commit" });
      try {
        await expect(page.locator("#view-start")).toBeVisible();
        await expect(page.locator("main button:enabled:visible")).toHaveCount(
          0,
        );
      } finally {
        resume();
      }
      const retry = page.locator("#view-static a");
      await expect(retry).toBeVisible();
      await page.unroute("**/*.js");
      await retry.click();
      await expect(page).toHaveURL(url);
      await expect(page.locator("#view-start")).toBeHidden();
      await expect(page.locator("#" + result)).toContainText(answer);
    },
  );
}
