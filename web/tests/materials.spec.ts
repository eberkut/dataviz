import { readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./site";

const route = "what-we-unearth/";

test("the starting comparison and its exact figures work without scripts", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto(route + "?view=countries&country=SE");
    await expect(page.locator("#view-static")).toBeVisible();
    await expect(page.locator("#ore-year")).toBeHidden();
    await expect(page.locator("#chart svg").first()).toBeVisible();
    await expect(page.locator("#lead")).toContainText(
      /2024.*249\.5 million tonnes.*copper/,
    );
    await expect(page.locator("#finding")).toContainText(
      /Construction.*13\.38 million tonnes more/,
    );
    await expect(page.locator("#breakdown")).toContainText(
      /Other final uses\s*59\.7%/,
    );
    await page.locator("#numbers summary").click();
    const tables = page.locator("#numbers table");
    await expect(tables.first().locator("td")).toHaveText([
      "56,975,857",
      "15,265,247",
      "13,856,856",
      "14,475,942",
      "43,598,045",
      "148,959,303",
      "249,533,205",
    ]);
    await expect(tables.last().locator("tr")).toHaveCount(15);
    await expect(tables.last().locator("tr").last()).toContainText(
      /2024.*13,377,812/,
    );
  } finally {
    await page.close();
  }
});

test("a keyboard prediction reveals the reversal for iron and keeps the copper reference", async ({
  page,
}) => {
  await page.goto(route);
  await page.locator("[data-guess=construction]").press("Enter");
  await expect(page.locator("#feedback")).toBeVisible();
  await expect(page.locator("#feedback")).toContainText("construction");
  await expect(page.locator("#finding")).toBeFocused();
  await expect(page.locator("#finding")).toContainText(
    /three groups.*4\.28 million tonnes more/i,
  );
  await expect(page.locator("#chart")).toContainText(
    /copper.*2024.*56\.98.*43\.60/i,
  );
  await expect(page.locator("[data-metal=iron]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#ore-year").press("ArrowLeft");
  await expect(page.locator("#feedback")).toBeHidden();
  await expect(page.locator("#chart")).toContainText(/copper.*2023/i);
  await page.locator("#later-year").click();
  await expect(page.locator("#later-year")).toBeDisabled();
  await page.locator("#reset").click();
  await expect(page.locator("#predict")).toBeVisible();
  await expect(page.locator("[data-metal=copper]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a revised edition and an unavailable year are disclosed before sharing", async ({
  page,
}) => {
  await page.goto(
    route + "?metal=iron&year=2099&edition=2024&sha256=" + "0".repeat(64),
  );
  await expect(page.locator("#notice")).toContainText(/dataset.*unavailable/);
  await expect(page.locator("#ore-year")).toHaveValue("2024");
  await expect(page.locator("[data-metal=iron]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#earlier-year").click();
  await expect(page.locator("#notice")).toBeHidden();
  const digest = await page.locator("#snapshot").getAttribute("data-sha256");
  const params = new URL(page.url()).searchParams;
  expect(params.get("sha256")).toBe(digest);
  expect(params.get("year")).toBe("2023");
});

async function checkLayout(page: Page, browser: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  if (browser === "chromium") {
    const audit = await new AxeBuilder({ page }).analyze();
    expect(
      audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    ).toEqual([]);
  }
}

test("the close-up survives sharing without changing the common scale", async ({
  page,
  browserName,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route);
  await page.locator("[data-metal=nickel]").click();
  await expect(page.locator("#finding")).toContainText("64,976");
  await expect(page.locator("#comparison-note")).toContainText("uncertainty");
  await page.locator("#zoom").check();
  await page.locator("#view-share").click();
  const link = page.locator("#view-link");
  await expect(link).toBeVisible();
  const shared = new URL(await link.inputValue());
  const digest = await page.locator("#snapshot").getAttribute("data-sha256");
  expect(Object.fromEntries(shared.searchParams)).toEqual({
    view: "products",
    metal: "nickel",
    year: "2024",
    zoom: "1",
    edition: "2024",
    sha256: digest,
  });
  await page.goto(shared.href);
  await expect(page.locator("#zoom")).toBeChecked();
  await expect(page.locator("#detail")).toBeVisible();
  await expect(page.locator("#chart")).toContainText("70 Mt");
  await expect(page.locator("#detail")).toContainText(/Nickel.*5 Mt/);
  await page.locator("#numbers summary").click();
  await checkLayout(page, browserName);
  const svg = (await download(page, "svg")).toString();
  expect(svg).toContain("3,346,974");
  expect(svg).toContain("Close-up");
  expect(svg).toContain(digest!.slice(0, 12));
  await page.locator("[data-metal=aluminium]").click();
  await expect(page.locator("#view-download")).toBeHidden();
  await expect(page.locator("#lead")).toContainText("bauxite");
  await page.goBack();
  await expect(page.locator("#zoom")).toBeChecked();
  await expect(page.locator("#detail")).toContainText("Nickel");
});

async function download(page: Page, format: "svg" | "png") {
  const event = page.waitForEvent("download");
  await page.locator("#view-" + format).click();
  const file = await event;
  expect(file.suggestedFilename()).toBe("what-we-unearth-2024." + format);
  return readFile(await file.path());
}

test("country comparisons retain both quality flags across reload and export", async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route);
  await page.locator("[data-view=countries]").click();
  await expect(page.locator("#country-summary")).toContainText(
    /France.*91,738,114.*imputed/,
  );
  await page.locator("#country").selectOption("BG");
  await page.locator("#ore-year").press("Home");
  await expect(page.locator("#earlier-year")).toBeDisabled();
  await expect(page).toHaveURL(/country=BG.*year=2010/);
  await page.reload();
  await expect(page.locator("#country")).toHaveValue("BG");
  await expect(page.locator("#products")).toBeHidden();
  await expect(page.locator("#country-chart tbody tr")).toHaveCount(10);
  for (const id of ["#country-summary", "#country-chart tr.selected"]) {
    await expect(page.locator(id)).toContainText(
      /Bulgaria.*28,007,898.*estimated.*10,031,884.*imputed/,
    );
  }
  await checkLayout(page, browserName);
  const svg = (await download(page, "svg")).toString();
  expect(svg).toContain("Bulgaria · All metal ores · 2010");
  expect(svg).toMatch(/28,007,898.*10,031,884.*estimated.*imputed/s);
  expect(svg).toContain("Eurostat");
  const png = await download(page, "png");
  const bars = await page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      // Sample the plot, away from the coloured labels and legend.
      const pixels = ctx.getImageData(250, 320, 420, 700).data;
      let teal = 0,
        clay = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 1] > pixels[i] + 60) teal++;
        if (pixels[i] > pixels[i + 1] + 60) clay++;
      }
      return { teal, clay };
    },
    "data:image/png;base64," + png.toString("base64"),
  );
  expect(bars.teal).toBeGreaterThan(1000);
  expect(bars.clay).toBeGreaterThan(1000);
});

test("the year controls stay under a stationary finger and the gap chart selects the same year", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto(route);
  await page.evaluate(() => document.fonts.ready);
  const control = page.locator("#earlier-year");
  await expect(control).toBeVisible();
  const box = (await control.boundingBox())!;
  for (let i = 0; i < 2; i++)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("#ore-year")).toHaveValue("2022");
  await page.locator("[data-metal=nickel]").click();
  await page.locator('.gap-plot input[value="2012"]').click();
  await expect(page.locator("#ore-year")).toHaveValue("2012");
  await expect(page.locator(".selected-gap")).toContainText(
    /2012.*Three groups higher by 8,063 t/,
  );
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#ore-year")).toHaveValue("2013");
  await expect(page.locator(".gap-plot input:checked")).toBeFocused();
  await expect(page).toHaveURL(/metal=nickel&year=2013/);
});

test("enlarged text keeps the prediction answer on screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(route + "?year=2020");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.locator("[data-guess=groups]").press("Enter");
  await expect(page.locator("#finding")).toBeFocused();
  await expect(page.locator("#finding")).toBeInViewport();
  await expect(page.locator("#comparison-note")).toContainText(
    /21\.67 Mt less.*8\.17 Mt less/,
  );
  await page.locator("[data-view=countries]").click();
  await expect(page.locator("#country-chart tr.selected th")).toHaveText(
    "France",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("an overdue annual release keeps the last edition and its download available", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2027-12-15T00:00:00Z"));
  await page.goto(route);
  await expect(page.locator("#stale")).toBeVisible();
  await expect(page.locator("#stale a")).toHaveAttribute(
    "href",
    (await page.locator("#sources a[download]").getAttribute("href")) as string,
  );
  await expect(page.locator("#ore-year")).toHaveValue("2024");
});

test("both source links preserve a year change still waiting for its history write", async ({
  page,
}) => {
  await page.goto(route + "?metal=nickel&year=2018");
  await expect(page.locator("#ore-year")).toBeVisible();
  for (const [link, year] of [
    [".coverage a", "2012"],
    ["footer a", "2019"],
  ]) {
    await page.evaluate(
      ([link, year]) => {
        const slider = document.querySelector<HTMLInputElement>("#ore-year")!;
        slider.value = year;
        slider.dispatchEvent(new Event("input"));
        document.querySelector<HTMLAnchorElement>(link)!.click();
      },
      [link, year],
    );
    await expect(page).toHaveURL(
      new RegExp("metal=nickel&year=" + year + ".*#sources$"),
    );
    await expect(page.locator("#sources")).toBeInViewport();
    await page.goBack();
    await expect(page.locator("#ore-year")).toHaveValue(year);
  }
});

test("invalid embedded figures leave the static comparison intact", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL });
  try {
    await page.route("**/what-we-unearth/", async (request) => {
      const response = await request.fetch();
      const body = (await response.text()).replace(
        /"CPA_F":\{"t":\d+/,
        '"CPA_F":{"t":"<b>invalid</b>"',
      );
      await request.fulfill({ response, body });
    });
    const error = page.waitForEvent("pageerror");
    await page.goto(route);
    expect((await error).message).toContain("Invalid materials snapshot");
    await expect(page.locator("#view-static")).toContainText(
      "could not be verified",
    );
    await expect(page.locator("#ore-year")).toBeHidden();
    await expect(page.locator("#finding")).toContainText("13.38 million");
  } finally {
    await page.close();
  }
});
