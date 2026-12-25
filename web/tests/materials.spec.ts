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
    await expect(page.locator('#history input[value="2012"]')).toBeDisabled();
    await expect(page.locator("h1")).toHaveText("What do we mine for?");
    await expect(page.locator("#lead")).toContainText(
      /2024.*670\.00 Mt.*Construction.*124\.29 Mt.*18\.6%/,
    );
    await expect(page.locator('.use[data-use="CPA_C29"]')).toContainText(
      "71.48 Mt",
    );
    await page.locator("#ore-detail summary").click();
    await expect(page.locator("#by-ore tbody tr")).toHaveCount(12);
    await expect(
      page.locator("#by-ore tr").filter({ hasText: "Copper" }),
    ).toContainText(/22\.8%.*Construction/);
    await page.locator("#numbers summary").click();
    await expect(page.locator("#product-table tbody tr")).toHaveCount(64);
    await expect(page.locator('[data-row="CPA_F"] td')).toHaveText([
      "1",
      "124,286,046",
      "18.6%",
    ]);
    await expect(page.locator('[data-row="CPA_C18"] td').nth(1)).toHaveText(
      "-80,483",
    );
    await page.locator("#history summary").click();
    const years = page.locator("#history tbody tr");
    await expect(years).toHaveCount(15);
    await expect(years.last()).toContainText(/2024.*124,286,046/);
  } finally {
    await page.close();
  }
});

test("arrow keys inspect the matrix before Enter changes the ore and use", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route);
  const chart = page.locator("#chart");
  const stop = chart.locator('[data-ore][tabindex="0"]');
  await expect(stop).toHaveCount(1);
  const copper = chart.locator('[data-ore="copper"][data-use="CPA_F"]');
  await copper.focus();
  await expect(page.locator("#inspection")).toContainText(
    /Copper.*Construction.*22\.8%.*56,975,857/,
  );
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  const iron = chart.locator('[data-ore="iron"][data-use="CPA_C29"]');
  await expect(iron).toBeFocused();
  await expect(chart.locator(".ore-head .traced")).toHaveText("Iron");
  await expect(chart.locator(".matrix-row:has(.inspected) .use")).toContainText(
    "Motor vehicles",
  );
  await expect(page.locator("#inspection")).toContainText(
    /Iron.*Motor vehicles.*14\.6%.*28,545,235/,
  );
  await expect(page.locator("#metal")).toHaveValue("all");
  await expect(page.locator("#category")).toHaveValue("CPA_F");
  await page.keyboard.press("Enter");
  await expect(iron).toBeFocused();
  await expect(stop).toHaveCount(1);
  await expect(page.locator("#metal")).toHaveValue("iron");
  await expect(page.locator("#category")).toHaveValue("CPA_C29");
  await expect(page.locator("#history p")).toContainText("28,545,235");
  await expect(page.locator("h1")).toHaveText("What do we mine for?");
  await page.goBack();
  await expect(page.locator("#metal")).toHaveValue("all");
  await expect(page.locator("#category")).toHaveValue("CPA_F");
});

test("keyboard focus follows a use from the last row to the first", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1150, height: 420 });
  await page.goto(route);
  const research = page.locator('[data-ore="uranium"][data-use="CPA_M72"]');
  await research.evaluate((cell) => cell.scrollIntoView({ block: "center" }));
  await research.press("Enter");
  await expect(page.locator("#metal")).toHaveValue("uranium");
  await expect(research).toBeFocused();
  await expect(research).toBeInViewport();
});

test("reordering the rows keeps the selected circle in the readout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route);
  const gold = page.locator('[data-ore="gold"][data-use="CPA_C31_32"]');
  await gold.click();
  await expect(page.locator("#history h2")).toContainText(/Furniture.*Gold/);
  await expect(page.locator("#inspection")).toContainText(
    /Gold.*Furniture.*70\.8%/,
  );
});

test("the silver comparison follows one year across both charts and the shared URL", async ({
  page,
}) => {
  await page.goto(route + "?year=2010");
  await expect(page.locator(".history-heading")).toContainText(
    "changed 5 times",
  );
  await page.locator("#silver-link").click();
  await expect(page.locator("#metal")).toHaveValue("silver");
  await expect(page.locator("#category")).toHaveValue("CPA_C29");
  await expect(page.locator("#history h2")).toBeFocused();
  await page.locator("#history svg.shares").click();
  await expect(page.locator("#ore-year")).toHaveValue("2017");
  await expect(page.locator("#history .history-key")).toContainText(
    /16\.1%.*16\.2%/s,
  );
  await expect(page.locator(".annual-ore input:checked")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#history .history-key")).toContainText(
    /17\.2%.*16\.0%/s,
  );
  await expect(page).toHaveURL(/metal=silver&year=2018&category=CPA_C29/);
  await page.reload();
  await expect(page.locator("#history .history-key")).toContainText(
    /17\.2%.*16\.0%/s,
  );
});

test("selecting a use follows its ore shares, annual figures and reset", async ({
  page,
}) => {
  await page.goto(route);
  await expect(page.locator("#metal option")).toHaveCount(13);
  await expect(page.locator("#category option")).toHaveCount(64);
  const vehicles = page.locator('.use[data-use="CPA_C29"]');
  await vehicles.press("Enter");
  await expect(vehicles).toBeFocused();
  await expect(vehicles).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#category")).toHaveValue("CPA_C29");
  await expect(page.locator("#history p")).toContainText("71,476,506");
  await page.locator("#ore-detail summary").click();
  await expect(page.locator("#by-ore caption")).toContainText("Motor vehicles");
  await expect(
    page.locator("#by-ore tbody tr").filter({ hasText: "Bauxite" }),
  ).toContainText(/22\.0%.*Motor vehicles/);
  await page.locator("#metal").selectOption("aluminium");
  await expect(page.locator("#lead")).toContainText(/Motor vehicles.*7\.42 Mt/);
  await expect(page.locator("#history p")).toContainText("7,423,371");
  await page.locator("#ore-year").press("ArrowLeft");
  await expect(page.locator("#history p")).toContainText("2023");
  await page.locator("#later-year").click();
  await expect(page.locator("#later-year")).toBeDisabled();
  await page.locator("#reset").click();
  await expect(page.locator("#metal")).toHaveValue("all");
  await expect(page.locator("#category")).toHaveValue("CPA_F");
  await expect(page.locator("#history p")).toContainText("124,286,046");
});

test("an explicit default category is a valid selection", async ({ page }) => {
  await page.goto(route + "?metal=tin&category=CPA_F");
  await expect(page.locator("#metal")).toHaveValue("tin");
  await expect(page.locator("#category")).toHaveValue("CPA_F");
  await expect(page.locator("#notice")).toBeHidden();
});

test("a revised edition and an unavailable year are disclosed before sharing", async ({
  page,
}) => {
  await page.goto(
    route + "?metal=iron&year=2099&edition=2024&sha256=" + "0".repeat(64),
  );
  await expect(page.locator("#notice")).toContainText(/dataset.*unavailable/);
  await expect(page.locator("#ore-year")).toHaveValue("2024");
  await expect(page.locator("#metal")).toHaveValue("iron");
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

test("a negative use outside the leading categories survives sharing and export", async ({
  page,
  browserName,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route);
  await page.locator("#metal").selectOption("copper");
  await page.locator("#category").selectOption("CPA_C18");
  await expect(page.locator(".dots").first()).toBeHidden();
  await expect(page.locator('.use[data-use="CPA_C18"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#history p")).toContainText("-42,684");
  await expect(page.locator("#announce")).toContainText(
    /-42,684.*negative contribution/,
  );
  await page.locator("#view-share").click();
  const link = page.locator("#view-link");
  await expect(link).toBeVisible();
  const shared = new URL(await link.inputValue());
  const digest = await page.locator("#snapshot").getAttribute("data-sha256");
  expect(Object.fromEntries(shared.searchParams)).toEqual({
    view: "products",
    metal: "copper",
    year: "2024",
    category: "CPA_C18",
    edition: "2024",
    sha256: digest,
  });
  await page.goto(shared.href);
  await expect(page.locator("#category")).toHaveValue("CPA_C18");
  await expect(page.locator("#metal")).toHaveValue("copper");
  await page.locator("#ore-detail summary").click();
  await page.locator("#numbers summary").click();
  await page.locator("#history summary").click();
  await expect(page.locator("#by-ore caption")).toContainText(
    "Printing and recording",
  );
  await expect(page.locator("#product-table .selected")).toContainText(
    "-42,684",
  );
  await expect(page.locator("#history tbody tr").last()).toContainText(
    "-42,684",
  );
  await checkLayout(page, browserName);
  const svg = (await download(page, "svg")).toString();
  expect(svg).toContain("Printing and recording");
  expect(svg).toContain("2024 · -42,684");
  expect(svg).toContain("249,533,205");
  expect(svg).toContain(digest!.slice(0, 12));
  await page.locator("#metal").selectOption("aluminium");
  await expect(page.locator("#view-download")).toBeHidden();
  await expect(page.locator("#lead")).toContainText(/bauxite/i);
  await page.goBack();
  await expect(page.locator("#metal")).toHaveValue("copper");
  await expect(page.locator("#history p")).toContainText("-42,684");
  await expect(page.locator("#announce")).toContainText(
    /-42,684.*negative contribution/,
  );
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
    /France.*91,738,114.*imputed/s,
  );
  await expect(page.locator("#country-chart")).toContainText("24 of 27");
  await page.locator("#country").selectOption("NL");
  await expect(page.locator("#country-summary dd")).toContainText([
    "0 tonnes",
    "29,364,512 tonnes",
  ]);
  await expect(page.locator("#country-summary .ore-ratio")).toHaveCount(0);
  await expect(
    page.locator('#country-chart [data-country="NL"]'),
  ).toHaveAttribute("aria-pressed", "true");
  await page.locator("#country").selectOption("BG");
  await page.locator("#ore-year").press("Home");
  await expect(page.locator("#earlier-year")).toBeDisabled();
  await expect(page).toHaveURL(/country=BG.*year=2010/);
  await page.reload();
  await expect(page.locator("#country")).toHaveValue("BG");
  await expect(page.locator("#products")).toBeHidden();
  await expect(page.locator("#country-chart tbody tr")).toHaveCount(27);
  for (const id of ["#country-summary", "#country-chart tr.selected"]) {
    await expect(page.locator(id)).toContainText(
      /Bulgaria.*28,007,898.*estimated.*10,031,884.*imputed/s,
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
      const pixels = ctx.getImageData(267, 420, 390, canvas.height - 660).data;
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

test("the year controls stay under a stationary finger and the annual plot follows the same selection", async ({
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
  await page.locator("#metal").selectOption("nickel");
  for (let i = 0; i < 3; i++)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("#ore-year")).toHaveValue("2019");
  await page.locator(".annual-ore label").filter({ hasText: "2012" }).click();
  await expect(page.locator("#ore-year")).toHaveValue("2012");
  await expect(page.locator("#history p")).toContainText(/2012.*3,379,744/);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#ore-year")).toHaveValue("2013");
  await expect(page.locator(".annual-ore input:checked")).toBeFocused();
  await expect(page).toHaveURL(/metal=nickel&year=2013/);
});

test("long category labels and national figures fit with enlarged text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(route + "?year=2020");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.locator("#metal").selectOption("platinum");
  await page.locator("#category").selectOption("CPA_O");
  await page.locator("#numbers summary").click();
  await page.locator("#ore-detail summary").click();
  await expect(page.locator("#history h2")).toContainText(
    "Public administration",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.locator("[data-view=countries]").click();
  await expect(page.locator("#country-chart tr.selected th")).toHaveText(
    "France",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("the common year determines freshness even after an unchanged recheck", async ({
  page,
}) => {
  await page.route("**/what-we-unearth/", async (request) => {
    const response = await request.fetch();
    const body = (await response.text()).replace(
      /"retrieved":"[\d-]+"/,
      '"retrieved":"2026-10-01"',
    );
    await request.fulfill({ response, body });
  });
  await page.clock.setFixedTime(new Date("2027-12-14T23:59:59Z"));
  await page.goto(route);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(page.locator("#stale")).toBeHidden();
  await page.clock.setFixedTime(new Date("2027-12-15T00:00:00Z"));
  await page.reload();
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
        /"latestCommonYear":\d{4}/,
        '"latestCommonYear":2010',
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
    await expect(page.locator('#history input[value="2012"]')).toBeDisabled();
    await expect(page.locator("#lead")).toContainText("124.29 Mt");
  } finally {
    await page.close();
  }
});

test("the country plot, close comparison and exact table follow the selected year", async ({
  page,
}) => {
  await page.goto(route + "?year=2023");
  await page.locator("#compare-countries").click();
  await expect(page.locator("#country")).toBeFocused();
  await expect(page.locator("#country-summary")).toContainText("France · 2023");
  await page.locator("#contrast-country").click();
  await expect(page.locator("#country")).toHaveValue("SE");
  await expect(page.locator('[data-country="SE"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#country-numbers summary").click();
  await page.locator('[data-country="BG"]').press("Enter");
  await expect(page.locator('[data-country="BG"]')).toBeFocused();
  await expect(page.locator("#country-chart tr.selected")).toBeVisible();
  await expect(page.locator("#country-chart tr.selected")).toContainText(
    "Bulgaria",
  );
  await expect(page).toHaveURL(/country=BG.*year=2023/);
  await page.goBack();
  await expect(page.locator("#country")).toHaveValue("SE");
});

test("visible year labels select the right column at both edges", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await page.goto(route);
  for (const year of ["2010", "2024"]) {
    await page.locator(".annual-ore label").filter({ hasText: year }).click();
    await expect(page.locator("#ore-year")).toHaveValue(year);
    await expect(page.locator(".annual-ore input:checked")).toHaveValue(year);
    await expect(page.locator("#history p")).toContainText(year);
  }
});

test("section navigation retains both comparisons and the country ranking", async ({
  page,
}) => {
  await page.goto(route + "?metal=silver&category=CPA_C29");
  await page.locator('[data-view="countries"]').click();
  const sweden = page.locator('button[data-country="SE"]');
  const row = await sweden.elementHandle();
  await sweden.click();
  expect(await row.evaluate((node) => node.isConnected)).toBe(true);
  await expect(page.locator("#announce")).toContainText(
    /Sweden.*Mined domestically.*Mined for domestic demand.*% of domestic extraction/,
  );
  await page.locator(".coverage a").click();
  await expect(page).toHaveURL(/country=SE.*#sources$/);
  await page.goBack();
  await page.locator('[data-view="products"]').click();
  await expect(page.locator("#metal")).toHaveValue("silver");
  await expect(page.locator("#category")).toHaveValue("CPA_C29");
  await expect(page.locator("#announce")).toContainText(
    /Silver.*Motor vehicles/i,
  );
  await page.locator("footer a").first().click();
  await page.locator('[data-view="countries"]').click();
  await expect(page.locator("#country")).toHaveValue("SE");
});

test("the spoken comparison identifies an unavailable share", async ({
  page,
}) => {
  await page.route("**/what-we-unearth/", async (request) => {
    const response = await request.fetch();
    // Remove the denominator from the earliest year only.
    const html = await response.text();
    const start = html.indexOf(">", html.indexOf('id="snapshot"')) + 1;
    const raw = html.slice(start, html.indexOf("</script>", start));
    const data: import("../src/projects/materials/model").Data =
      JSON.parse(raw);
    data.products[2010].MF221.TOTAL.t = null;
    const body = html.replace(raw, JSON.stringify(data));
    await request.fulfill({ response, body });
  });
  await page.goto(route);
  await page.locator("#metal").selectOption("copper");
  await page.locator("#ore-year").press("Home");
  await expect(page.locator("#announce")).toContainText(
    /2010.*Share unavailable/,
  );
});

test("the top eight and the other ore leaders stay distinct on narrow screens", async ({
  page,
}) => {
  await page.goto(route + "?metal=copper&year=2020&category=CPA_B");
  const mining = page.locator('.use[data-use="CPA_B"]');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(mining).toContainText(/56\s*Mining and quarrying/);
    await expect(page.locator(".rank-break")).toBeVisible();
    await expect(page.locator("[data-leader]:visible")).toHaveCount(
      width === 1440 ? 0 : 12,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 820 });
  await expect(page.locator(".leaders")).toContainText("Rank 56 for copper");
  await page.locator('[data-leader="uranium"]').press("Enter");
  await expect(page.locator("#metal")).toHaveValue("uranium");
  await expect(mining).toBeFocused();
  await expect(page.locator(".rank-break")).toBeHidden();
  await page.locator("#later-year").click();
  await expect(page.locator(".leaders h3")).toContainText("2021");
});

test("Back keeps the inactive product comparison without adding it to the country URL", async ({
  page,
}) => {
  await page.goto(route + "?metal=silver&year=2023&category=CPA_C29");
  const products = page.locator('[data-view="products"]');
  await page.locator('[data-view="countries"]').click();
  await products.click();
  await page.goBack();
  await expect(page).not.toHaveURL(/metal=/);
  await products.click();
  await expect(page.locator("#metal")).toHaveValue("silver");
  await expect(page.locator("#category")).toHaveValue("CPA_C29");
  await page.locator("#mining-link").click();
  await expect(page.locator("#history p")).toContainText(/2020.*10,470,859/);
});
