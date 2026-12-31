import { downloadBytes } from "./download";
import type { Data } from "../src/projects/prices/schema";
import { expect, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { readFileSync } from "node:fs";
import {
  blockedScripts,
  openPrices,
  prices,
  test,
  waitForPrices,
} from "./site";
import { fixtures, fixtureTest, productionTest } from "./prepared";

const data: Data = JSON.parse(readFileSync(".prepared/prices.json", "utf8"));

test("keyboard and touch changes survive navigation and sharing", async ({
  page,
  browserName,
}) => {
  await openPrices(page);
  const count = page.locator("#count");
  const summary = page.locator("#summary");
  const premium = page.locator("#prime");
  const matched = page.locator("#commun");
  await expect(summary).toContainText(/import|hors France/i);
  if (fixtures)
    await expect(summary).toHaveText(
      /16 (semaines )?sur 17.*3 (semaines )?sur 17/,
    );
  const loose = page.locator("[name=format][value=vrac]");
  const net = page.locator("[name=format][value=filet]");
  if (browserName === "webkit")
    await page
      .locator("label:has([value=filet]), label[for=filet]")
      .first()
      .tap();
  else {
    await loose.focus();
    await page.keyboard.press("ArrowRight");
  }
  await expect(net).toBeChecked();
  if (fixtures) await expect(count).toHaveText("3/17");
  await premium.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(premium).toHaveValue("25");
  await expect(premium).toHaveAccessibleDescription("0,25 €/kg");
  await expect(premium).toBeFocused();
  if (fixtures) {
    await expect(summary).toContainText("0,25");
    await expect(summary).toHaveText(
      /17 (semaines )?sur 17.*13 (semaines )?sur 17/,
    );
    await expect(page.locator("#gain")).toContainText("10");
    await expect(count).toHaveText("13/17");
  }
  await matched.press("Space");
  await expect(matched).not.toBeChecked();
  await expect(page).toHaveURL(/commun=0/);
  const url = new URL(page.url());
  expect(url.searchParams.get("prime")).toBe("0.25");
  expect(url.searchParams.get("format")).toBe("filet");
  expect(url.searchParams.get("edition")).toBeTruthy();
  expect(url.searchParams.get("sha256")).toMatch(/^[a-f0-9]{64}$/);
  const result = await count.textContent();
  await page.reload();
  await expect(matched).not.toBeChecked();
  await expect(net).toBeChecked();
  await expect(premium).toHaveValue("25");
  await expect(count).toHaveText(result!);
  await page.goBack();
  await expect(matched).toBeChecked();
  await page.goForward();
  await expect(matched).not.toBeChecked();
  await premium.press("Home");
  if (fixtures) await expect(count).toHaveText("8/25");
  await page.locator("#reset").click();
  await expect(loose).toBeChecked();
  await expect(matched).toBeChecked();
});

test("the premium control stays under a stationary finger", async ({
  page,
  browserName,
}) => {
  await openPrices(page);
  for (const [width, month, matched] of [
    [390, "6", true],
    [390, "6", false],
    [1200, fixtures ? "6" : "5", true],
    [1440, fixtures ? "6" : "5", true],
  ] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    await page.locator("#mois").selectOption(month);
    await page.locator("#commun").setChecked(matched);
    await page.locator("#prime").fill("0");
    const more = page.locator("#more");
    await more.scrollIntoViewIfNeeded();
    const box = await more.boundingBox();
    if (!box) throw Error("Missing premium control");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    for (let i = 0; i < 5; i++) {
      expect((await more.boundingBox())!.y).toBeCloseTo(box.y, 0);
      if (browserName === "webkit") await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    }
    await expect(page.locator("#prime")).toHaveValue("25");
  }
});

test("static fallback retries the requested comparison after a script outage", async ({
  page,
}) => {
  let block = true;
  await page.route("**/*", (route) => {
    if (!block || route.request().resourceType() !== "script")
      return route.fallback();
    blockedScripts.add(route.request());
    return route.abort();
  });
  await page.goto("a-prix-mur/?produit=aubergine&mois=4&prime=0.25");
  await expect(page.locator("#fallback")).toBeVisible();
  await expect(page.locator("#catalogue-fallback")).toBeVisible();
  await expect(page.locator("#harvest a[data-key][href]")).toHaveCount(0);
  await expect(page.locator("#choose-crop")).toBeHidden();
  await page.locator("#catalogue-panel summary").click();
  await expect(page.locator(".crop svg").first()).toBeHidden();
  await expect(page.locator(".crop .monthly-count").first()).toHaveText(
    /^(\d+\/\d+|—)$/,
  );
  await page.locator("#figures-panel summary").click();
  await expect(page.locator("#figures .crop-row").first()).toBeVisible();
  await expect(page.locator("#summary")).toContainText(/vrac/i);
  await expect(page.locator("#prime")).toBeHidden();
  await page.locator("#weekly > summary").click();
  await expect(page.locator("#weeks tbody tr").first()).toBeVisible();
  block = false;
  await page.locator("#fallback a").click();
  await expect(page.locator("#fallback")).toBeHidden();
  await expect(page.locator("#produit")).toHaveValue("aubergine");
  await expect(page.locator("#mois")).toHaveValue("4");
  await expect(page.locator("#prime")).toHaveValue("25");
});

test("the opening calendars stay in place when the picker becomes available", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 823 });
  await page.route("**/*.js", (route) => {
    blockedScripts.add(route.request());
    return route.abort();
  });
  await page.goto(prices.slug);
  const calendars = page.locator(".highlights");
  await expect(calendars).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const top = () => calendars.evaluate((el) => el.getBoundingClientRect().top);
  const before = await top();
  await page.unroute("**/*.js");
  await page.reload();
  await waitForPrices(page);
  expect(Math.abs((await top()) - before)).toBeLessThan(1);
});

test("the catalogue keeps the month when correcting an expired link", async ({
  page,
}) => {
  await page.goto(prices.slug + "?marche=9&edition=old");
  await waitForPrices(page);
  await page.locator("#unavailable a").click();
  await expect(page.locator("#unavailable")).toBeHidden();
  await expect(page.locator("#harvest-month")).toHaveValue("9");
  await expect(page).toHaveURL(/\?marche=9$/);
  await expect(page.locator("#figures a").first()).toHaveAttribute(
    "href",
    /sha256=[a-f0-9]{64}/,
  );
  await expectAccessible(page, { seriousOnly: true });
});

test("an invalid catalogue month returns to the annual overview", async ({
  page,
}) => {
  await page.goto(prices.slug + "?marche=13&edition=old");
  await waitForPrices(page);
  await expect(page.locator("#harvest-month")).toHaveValue("0");
  await expect(page.locator("#unavailable a")).toHaveAttribute(
    "href",
    new URL(page.url()).pathname,
  );
});

test("accessible comparison and source details", async ({ page }) => {
  await openPrices(page);
  await expectAccessible(page, { seriousOnly: true });
  await page.locator("#prime").press("ArrowRight");
  await page.locator("#week").selectOption("2026-06-04");
  await page.locator("#paired summary").click();
  await expectAccessible(page, { seriousOnly: true });
  await page.locator('a[href="#sources"]:visible').first().click();
  await expect(page.locator("#sources")).toHaveJSProperty("open", true);
  await expectAccessible(page, { seriousOnly: true });
});

async function download(page: Page, selector: string, extension: string) {
  const bytes = await downloadBytes(page, selector, "a-prix-mur." + extension);
  await expect(page.locator("#download")).toBeVisible();
  return bytes;
}

test("SVG preserves the weekly comparison without an external document", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("label:has([value=filet])").click();
  await page.locator("#week").selectOption("2023-06-15");
  for (let i = 0; i < 5; i++) await page.locator("#prime").press("ArrowRight");
  const bytes = await download(page, "#svg", "svg");
  const card = await page.evaluate((source) => {
    const svg = new DOMParser().parseFromString(source, "image/svg+xml");
    return {
      root: svg.documentElement.localName,
      external: svg.querySelectorAll(
        "script,foreignObject,image, [href^='http']",
      ).length,
      text: Array.from(svg.querySelectorAll("text"), (node) => node.textContent)
        .join(" ")
        .replace(/\s+/g, " "),
    };
  }, bytes.toString("utf8"));
  expect(card.root).toBe("svg");
  expect(card.external).toBe(0);
  const legend = await page.locator(".legend span").allInnerTexts();
  expect(new Set(legend).size).toBe(6);
  for (const label of legend) expect(card.text).toContain(label);
  expect(card.text).toMatch(/import|hors France/i);
  expect(card.text).toContain("FranceAgriMer");
  expect(card.text).toContain("M2502");
  expect(card.text).toContain(data.retrieved.split("-").reverse().join("/"));
  expect(card.text).toContain(data.edition);
  expect(card.text).toContain("0,25");
  expect(card.text).toContain("15/06/2023");
  expect(/démonstration/i.test(card.text)).toBe(fixtures);
  if (fixtures) {
    for (const price of ["2,36", "2,03", "0,33"])
      expect(card.text).toContain(price);
  }
});

test("PNG includes the wheel and an opaque footer", async ({ page }) => {
  await openPrices(page);
  const bytes = await download(page, "#export", "png");
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  // Inspect the downloaded pixels too. A missing wheel leaves the centre blank
  // even when a legend and caption were successfully painted.
  const ink = await page.evaluate(async (encoded) => {
    const image = new Image();
    image.src = "data:image/png;base64," + encoded;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 160;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, 160, 160);
    const pixels = context.getImageData(40, 40, 80, 80).data;
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i]! < 160 && pixels[i + 3]! > 200) dark++;
    const footerAlpha = context.getImageData(0, 159, 1, 1).data[3];
    return { dark, footerAlpha };
  }, bytes.toString("base64"));
  expect(ink.dark).toBeGreaterThan(30);
  expect(ink.footerAlpha).toBe(255);
});

test("slow enhancement keeps the static result available", async ({ page }) => {
  const gate = Promise.withResolvers<void>();
  await page.route("**/*.js", async (route) => {
    await gate.promise;
    await route.fallback();
  });
  await page.goto("a-prix-mur/", { waitUntil: "commit" });
  try {
    await expect(page.locator("#harvest")).toBeVisible();
  } finally {
    gate.resolve();
  }
  await page.waitForFunction(
    () => performance.getEntriesByName("chart-ready").length > 0,
  );
});

test("narrow screens, long labels and enlarged text fit the viewport", async ({
  page,
}) => {
  await openPrices(page);
  expect(
    await page.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  ).toBe(true);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator("#summary")).toBeInViewport({ ratio: 1 });
    if (width === 390) {
      await expect(page.locator("#count")).toBeInViewport();
      await expect(page.locator("#packs")).toBeInViewport();
      await expect(page.locator("#wheel")).toBeInViewport({ ratio: 0.9 });
    }
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  await page.locator("#weekly > summary").click();
  await page.locator("#produit").evaluate((element) => {
    const option = (element as HTMLSelectElement).selectedOptions[0]!;
    option.textContent =
      "Courgette longue verte française vendue au kilogramme";
    document.documentElement.style.fontSize = "200%";
  });
  for (const width of [320, 360, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    const june = page.locator('#annual [data-month="6"] .track i');
    expect(await june.evaluate((bar) => bar.clientWidth)).toBeGreaterThan(0);
    const nav = await page.locator("nav").boundingBox();
    expect(nav!.x).toBeGreaterThanOrEqual(0);
    expect(nav!.x + nav!.width).toBeLessThanOrEqual(width);
  }
});

fixtureTest("fixture layout", async ({ page, browserName }) => {
  await page.addInitScript(() => {
    Date.now = () => Date.parse("2026-12-22T12:00:00Z");
  });
  test.skip(browserName !== "chromium" || process.env.SCREENSHOTS !== "1");
  await openPrices(page);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot("june-" + width + ".png", {
      maxDiffPixelRatio: 0.01,
    });
  }
});

test("the manual share link reproduces the weekly table", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      share: { value: undefined },
      clipboard: { value: undefined },
    });
  });
  await openPrices(page);
  await page.locator("label:has([value=filet])").click();
  for (let i = 0; i < 5; i++) await page.locator("#prime").press("ArrowRight");
  await page.locator("#week").selectOption("2023-06-15");
  await page.locator("#weekly > summary").click();
  const rows = page.locator("#weeks tbody tr");
  async function checkExample() {
    await expect(page.locator("#week")).toHaveValue("2023-06-15");
    await expect(page.locator("#commun")).toBeChecked();
    await expect(page.locator("[value=filet]")).toBeChecked();
    if (fixtures) {
      await expect(page.locator("#count")).toHaveText("13/17");
      await expect(
        page.locator('#weeks tr[data-date="2023-06-15"] td'),
      ).toHaveText(["2,36", "2,03", "+0,33", "Supplément dépassé"]);
    }
  }
  await checkExample();
  const initialRows = await rows.allTextContents();
  const expected = await page.locator("#count").textContent();
  await page.locator("#sort").selectOption("name");
  await page.locator("#share").click();
  await expect(page.locator("#link")).toBeVisible();
  const link = await page.locator("#link").inputValue();
  expect(link).toBe(page.url());
  await page.goto("./");
  await page.evaluate(() => document.fonts.ready);
  await page.goto(link);
  await expect(page.locator("#prime")).toHaveValue("25");
  await expect(page.locator("#count")).toHaveText(expected!);
  await expect(page.locator("#sort")).toHaveValue("name");
  await page.locator("#weekly > summary").click();
  await expect(rows).toHaveText(initialRows);
  await checkExample();
  await page.locator("#reset").click();
  await expect(page.locator("#sort")).toHaveValue("gap");
  await expect(page.locator("#weekly")).toHaveJSProperty("open", false);
});

test("weekly drill-down survives reload and clears on reset", async ({
  page,
}) => {
  await openPrices(page);
  const week = page.locator("#week");
  await week.selectOption("2021-06-10");
  await page.locator("#next-week").click();
  await expect(week).toHaveValue("2021-06-17");
  await page.locator("#prev-week").click();
  await expect(week).toHaveValue("2021-06-10");
  await page.locator("#next-week").click();
  await expect(page).toHaveURL(/jeudi=2021-06-17/);
  await page.reload();
  await expect(week).toHaveValue("2021-06-17");
  await expect(page.locator("#focus")).toContainText("17/06/2021");
  await page.locator("#reset").click();
  await expect(page).not.toHaveURL(/jeudi=/);
});

test("collection and credits are accessible, missing routes return 404", async ({
  page,
  request,
}) => {
  await page.goto("./");
  await expectAccessible(page, { seriousOnly: true });
  for (const [label, lang] of [
    ["About", "en"],
    ["À propos", "fr"],
  ]) {
    await page.getByRole("link", { name: label, exact: true }).click();
    await expect(page.locator("article:target")).toHaveAttribute("lang", lang);
    await page.goBack();
  }
  await page.goto("about/");
  await expectAccessible(page, { seriousOnly: true });
  const missing = await request.get("not-a-publication/");
  expect(missing.status()).toBe(404);
  expect(await missing.text()).toContain("Page introuvable");
});

test("old digest and aging observations give different notices", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Date.now = () => Date.parse("2099-12-31T12:00:00Z");
  });
  await page.goto(
    "a-prix-mur/?produit=aubergine&mois=4&sha256=" + "0".repeat(64),
  );
  await expect(page.locator("#unavailable")).toBeVisible();
  await expect(page.locator("#stale")).toBeVisible({ visible: !fixtures });
  await expect(page.locator(".watermark")).toBeVisible({ visible: fixtures });
  await page.locator("#unavailable a").click();
  await expect(page.locator("#unavailable")).toBeHidden();
  await expect(page.locator("#produit")).toHaveValue("aubergine");
  await expect(page.locator("#mois")).toHaveValue("4");
  await expect(page.locator("#stale")).toBeVisible({ visible: !fixtures });
  await page.locator("#produit").selectOption("fraise");
  await expect(page.locator("#stale")).toBeVisible({ visible: !fixtures });
});

test("August net prices remain available outside the common weeks", async ({
  page,
}) => {
  await openPrices(page);
  const months = page.locator("#annual button[data-month]");
  await expect(months).toHaveCount(12);
  await page.locator('#annual button[data-month="8"]').click();
  await expect(page.locator("#mois")).toHaveValue("8");
  const net = data.series.find((series) => series.key === "courgette-filet")!;
  const loose = data.series.find((series) => series.key === "courgette-vrac")!;
  const own = data.weeks.flatMap((date, i) =>
    date.slice(5, 7) === "08" && !net.values[i]!.includes(null) ? [i] : [],
  );
  const matched = own.filter((i) => !loose.values[i]!.includes(null));
  const answer = (indices: number[]) =>
    indices.length
      ? indices.filter((i) => net.values[i]![0]! <= net.values[i]![1]!).length +
        "/" +
        indices.length
      : "—";
  if (!matched.length && own.length) {
    await expect(page.locator("#basis")).toContainText(String(own.length));
    await page.locator("#independent").click();
    await expect(page.locator("[name=format][value=filet]")).toBeChecked();
    await expect(page.locator("#commun")).not.toBeChecked();
  } else {
    await page.locator("label:has([value=filet])").click();
    await expect(page.locator("#count")).toHaveText(answer(matched));
    await page.locator("#commun").uncheck();
  }
  await expect(page.locator("#count")).toHaveText(answer(own));
});

for (const missing of ["vrac", "filet"] as const) {
  test(`the page and SVG identify a missing ${missing} comparison before the alternative`, async ({
    page,
  }) => {
    const other = missing === "vrac" ? "filet" : "vrac";
    const pairs = (pack: string, month: string) =>
      data.series
        .find((series) => series.key === "courgette-" + pack)!
        .values.filter(
          (pair, i) =>
            data.weeks[i]!.slice(5, 7) === month && !pair.includes(null),
        );
    const months = new Set(data.weeks.map((date) => date.slice(5, 7)));
    const month = [...months].find(
      (m) => !pairs(missing, m).length && pairs(other, m).length,
    );
    test.skip(!month, "This edition has no month with only the other format.");
    const quotes = pairs(other, month!);
    const count = quotes.filter(
      ([fr, imported]) => fr! <= imported! + 25,
    ).length;
    await page.goto(
      `a-prix-mur/?format=${missing}&commun=0&mois=${month}&prime=0.25`,
    );
    const summary = page.locator("#summary");
    await expect(summary).toHaveText(
      new RegExp(`^Aucune semaine comparable en ${missing}\\. `),
    );
    await expect(summary).toContainText("0,25 €/kg");
    await expect(summary).toContainText("en " + other);
    const result =
      quotes.length === 1
        ? "la seule semaine comparable"
        : count === 0 || count === quotes.length
          ? `${quotes.length} semaines comparables`
          : `${count} semaine${count > 1 ? "s" : ""} sur ${quotes.length}`;
    await expect(summary).toContainText(result);
    await expect(page.locator("#count")).toHaveText("—");
    const image = await download(page, "#svg", "svg");
    const text = await page.evaluate((source) => {
      const svg = new DOMParser().parseFromString(source, "image/svg+xml");
      return Array.from(
        svg.querySelectorAll("text"),
        (node) => node.textContent,
      ).join(" ");
    }, image.toString("utf8"));
    expect(text).toContain(await summary.textContent());
  });
}

test("organic courgettes keep their own weeks from the selector and monthly table", async ({
  page,
}) => {
  await openPrices(page);
  const organic = data.series.find((s) => s.key === "courgette-bio")!;
  const pairs = organic.values.filter(
    (pair, i) => data.weeks[i]!.slice(5, 7) === "06" && !pair.includes(null),
  );
  const count = pairs.filter(([fr, other]) => fr! <= other!).length;
  const expected = pairs.length ? count + "/" + pairs.length : "—";
  const product = page.getByRole("combobox", {
    name: "Fruit ou légume",
    exact: true,
  });
  const link = page
    .locator("#products")
    .getByRole("link", { name: organic.name, exact: true });
  await product.selectOption(organic.key);
  await expect(page.locator("#packs")).toBeHidden();
  await expect(page.locator("#count")).toHaveText(expected);
  await expect(link).toHaveAttribute("aria-current", "true");
  await product.selectOption("courgette");
  await expect(link).not.toHaveAttribute("aria-current", "true");
  await link.click();
  const query = new URL(page.url()).searchParams;
  expect(query.get("produit")).toBe(organic.key);
  expect(query.has("format")).toBe(false);
  expect(query.has("commun")).toBe(false);
  await page.reload();
  await expect(product).toHaveValue(organic.key);
  await expect(page.locator("#packs")).toBeHidden();
  await expect(page.locator("#count")).toHaveText(expected);
  await expect(link).toHaveAttribute("aria-current", "true");
});

test("the monthly table sorts by name and opens the independent comparison", async ({
  page,
}) => {
  await openPrices(page);
  await expect(page.locator("#products")).toBeVisible();
  await page.locator("#sort").selectOption("name");
  const rows = page.locator("#products tbody tr");
  const names = await rows.locator("a").allInnerTexts();
  const totals = (await rows.locator("td:last-child").allInnerTexts()).map(
    (fraction) => Number(fraction.split("/")[1] ?? 0),
  );
  expect(names.length).toBeGreaterThan(1);
  const alphabetic = (a: string, b: string) => a.localeCompare(b, "fr");
  const supported = names.filter((_, i) => totals[i]! >= 5);
  const sparse = names.filter((_, i) => totals[i]! < 5);
  expect(names).toEqual([
    ...supported.sort(alphabetic),
    ...sparse.sort(alphabetic),
  ]);
  const net = rows.filter({ hasText: "Courgette en filet" });
  const expected = await net.locator("td:last-child").innerText();
  await page.context().setOffline(true);
  try {
    await net.getByRole("link").click();
  } finally {
    await page.context().setOffline(false);
  }
  await expect(page.locator("#commun")).not.toBeChecked();
  await expect(page.locator("[name=format][value=filet]")).toBeChecked();
  await expect(page.locator("#count")).toHaveText(expected);
});

test("the affordability ranking keeps sparse products out of the top group", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("#sort").selectOption("share");
  await expect(page).toHaveURL(/tri=share/);
  const fractions = await page
    .locator("#products tbody td:last-child")
    .allInnerTexts();
  const shares = fractions.map((text) => {
    const [count, total] = text.split("/").map(Number);
    return total && total >= 5 ? count! / total : -1;
  });
  expect(shares).toHaveLength(
    data.series.filter(({ values }) =>
      values.some(
        (pair, i) =>
          data.weeks[i]!.slice(5, 7) === "06" && !pair.includes(null),
      ),
    ).length,
  );
  expect(shares).toEqual([...shares].sort((a, b) => b - a));
  expect(shares[0]).toBeGreaterThanOrEqual(0);
});

fixtureTest(
  "inspecting a date beyond the survey leaves the chosen week intact",
  async ({ page }) => {
    await openPrices(page);
    const week = page.locator("#week");
    await week.selectOption("2023-06-15");
    const original = page.url();
    const pending = page.locator('#wheel path[data-date="2026-12-24"]');
    await pending.dispatchEvent("click");
    await expect(page.locator("#outside")).toContainText(
      /hors période|relevé/i,
    );
    await expect(page.locator("#focus")).toContainText("15/06/2023");
    await expect(week).toHaveValue("2023-06-15");
    expect(page.url()).toBe(original);
    await page.locator("#next-week").click();
    await expect(page.locator("#outside")).toBeEmpty();
    await expect(page.locator("#inspection")).toContainText("22/06/2023");
  },
);

test("the annual view follows a change of product and premium", async ({
  page,
}) => {
  await openPrices(page);
  await page.locator("#produit").selectOption("aubergine");
  const values = data.series.find((s) => s.key === "aubergine")!.values;
  const monthly = page.locator("#annual button b");
  for (const premium of [0, 25]) {
    if (premium)
      for (let i = 0; i < 5; i++)
        await page.locator("#prime").press("ArrowRight");
    const expected = Array.from({ length: 12 }, (_, i) => {
      const pairs = values.filter(
        (pair, j) =>
          !pair.includes(null) && Number(data.weeks[j]!.slice(5, 7)) === i + 1,
      );
      const count = pairs.filter(
        ([fr, other]) => fr! <= other! + premium,
      ).length;
      return pairs.length ? count + "/" + pairs.length : "—";
    });
    await expect(monthly).toHaveText(expected);
  }
});

test("weekly keyboard focus follows history and reset restores the default week", async ({
  page,
}) => {
  await openPrices(page);
  const week = page.locator("#week");
  const original = await week.inputValue();
  const active = page.locator("#timeline [aria-pressed=true]");
  await active.focus();
  await page.keyboard.press("ArrowRight");
  await expect(week).not.toHaveValue(original);
  await page.goBack();
  await expect(active).toBeFocused();
  await expect(week).toHaveValue(original);
  await page.goForward();
  await expect(active).toBeFocused();
  await expect(week).not.toHaveValue(original);
  await page.locator("#sort").selectOption("name");
  await page.locator("#reset").click();
  await expect(week).toHaveValue(original);
  await expect(page.locator("#sort")).toHaveValue("gap");
});

test("a slow PNG cannot replace a newer download or restore an obsolete one", async ({
  page,
}) => {
  await openPrices(page);
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await new Promise<void>((resolve) =>
        window.addEventListener("resume-export", () => resolve(), {
          once: true,
        }),
      );
      await decode.call(this);
      requestAnimationFrame(() =>
        window.dispatchEvent(new Event("export-finished")),
      );
    };
  });
  const resume = () =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.addEventListener("export-finished", () => resolve(), {
            once: true,
          });
          window.dispatchEvent(new Event("resume-export"));
        }),
    );
  const link = page.locator("#download");
  await page.locator("#export").click();
  await download(page, "#svg", "svg");
  await resume();
  await expect(link).toHaveAttribute("download", "a-prix-mur.svg");
  await page.locator("#export").click();
  await page.locator("#more").click();
  await resume();
  await expect(link).toBeHidden();
});

test("a calendar cell shows both prices and tracks the selected premium", async ({
  page,
}) => {
  await openPrices(page);
  await page
    .locator('#wheel path[data-date="2023-06-15"]')
    .dispatchEvent("click");
  const inspection = page.locator("#inspection");
  await expect(inspection).toContainText(
    /Courgette en vrac.*15\/06\/2023.*France .*€\/kg.*hors France .*€\/kg.*écart/,
  );
  await expect(page.locator("#week")).toHaveValue("2023-06-15");
  await page.locator("#more").click();
  await expect(inspection).toContainText("15/06/2023");
  if (fixtures) {
    const selected = '[data-date="2023-06-15"]';
    for (const [action, status, label] of [
      ["#less", "higher", "Supplément dépassé"],
      ["#more", "within", "Supplément accepté"],
    ] as const) {
      await page.locator(action).click();
      await expect(inspection).toContainText(label);
      const mark = page.locator("#wheel " + selected);
      await expect(mark).toHaveClass(new RegExp(status));
      await expect(mark.locator("title")).toContainText(label);
      const button = page.locator("#timeline " + selected);
      await expect(button).toHaveAccessibleName(new RegExp(label));
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator("#weeks " + selected + " td").last(),
      ).toHaveText(label);
    }
  }
});

test("the product catalogue groups all options and handles months without matches", async ({
  page,
}) => {
  await openPrices(page);
  const selector = page.locator("#produit");
  for (const [market, label] of [
    ["2502", "Légumes"],
    ["2503", "Fruits"],
  ] as const) {
    const expected = data.series
      .filter(
        (s) =>
          s.market === market &&
          !["courgette-vrac", "courgette-filet"].includes(s.key),
      )
      .map((s) => s.name);
    if (market === "2502") expected.push("Courgette longue verte");
    await expect(
      selector.locator('optgroup[label="' + label + '"] option'),
    ).toHaveText(expected.sort((a, b) => a.localeCompare(b, "fr")));
  }
  if (fixtures) {
    await page.locator("#mois").selectOption("1");
    await expect(page.locator("#no-products")).toBeVisible();
    await expect(page.locator("#products")).toBeHidden();
  }
});

test("the format example opens the paired weeks directly", async ({ page }) => {
  await page.goto(prices.slug);
  await page.locator("#format-example").click();
  await expect(page.locator("#paired-period")).toBeVisible();
  await expect(page.locator("#commun")).toBeChecked();
});

productionTest(
  "old comparisons keep their last year beside the fraction in both overviews",
  async ({ page }) => {
    await page.goto(prices.slug + "?marche=12");
    const link = page
      .locator("#catalogue .crop")
      .filter({ hasText: "Courgette longue verte bio" });
    await expect(link).toHaveAccessibleName(
      /5 semaines sur 5.*Dernière comparaison en 2022/,
    );
    await expect(link.locator("small")).toBeVisible();
    await page.locator("#figures-panel summary").click();
    const cell = page
      .locator(".crop-row")
      .filter({ hasText: "Courgette longue verte bio" })
      .locator('[data-period="12"]');
    await expect(cell.locator("small")).toContainText("2022");
    await expect(cell).toHaveAccessibleName(/Dernière comparaison en 2022/);
  },
);
