import { svgContents, viewPixels } from "./download";
import { expect, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { openPortFilters, projects, test } from "./site";

const route = projects.find(({ id }) => id === "ports")!.slug;

test("the collection links to the port study and its sources", async ({
  page,
}) => {
  await page.goto("./");
  await expect(
    page.getByRole("link", { name: "Sources and methods · Running Empty" }),
  ).toHaveAttribute("href", new URL(route, page.url()).pathname + "#sources");
  await page.getByRole("link", { name: /^Running Empty / }).click();
  await expect(page).toHaveURL(
    new URL(route, test.info().project.use.baseURL).href,
  );
  await expect(page.locator("#view-tools")).toBeVisible();
  await expect(page.locator("#finding")).toContainText("31 of 71");
});

test.describe("static opening", () => {
  test.use({ javaScriptEnabled: false });

  test("a shared link identifies the default sample before enhancement", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route + "?country=ES");
    const axis = page.locator("#quay text").last();
    expect((await axis.boundingBox())!.height).toBeGreaterThanOrEqual(11);
    await expect(page.locator("#quay [data-port]").last()).toBeInViewport();
    await expect(page.locator("#view-static")).toBeVisible();
    await expect(page.locator("#sample")).toContainText("71");
    await expect(page.locator("#intro")).toContainText(
      /2025.*20\.11%.*71 ports/,
    );
    await expect(page.locator("#summary .current")).toContainText(
      /23\.11%.*24\.74%/s,
    );
    await page.locator("#register summary").click();
    await expect(page.locator("#register tbody tr")).toHaveCount(71);
    await expect(page.locator("#register")).not.toContainText(/HaminaKotka/i);
    const port = page
      .locator("#register tr")
      .filter({ hasText: "Civitavecchia" });
    await expect(port).toContainText(/15\.81%.*27\.05%/s);
  });
});

test("the chart stays in place while the controls load", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 850 });
  const scripts = Promise.withResolvers<void>();
  await page.route("**/*.js", async (route) => {
    await scripts.promise;
    await route.fallback();
  });
  await page.goto(route, { waitUntil: "commit" });
  const chart = page.locator("#quay");
  await expect(chart).toBeVisible();
  // Firefox and WebKit can defer fonts.ready until the pending scripts run.
  await page.evaluate(async () => {
    await Promise.all(Array.from(document.fonts, (face) => face.load()));
  });
  const before = await chart.boundingBox();
  scripts.resolve();
  await expect(page.locator("#split")).toBeVisible();
  const after = await chart.boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
});

test("recombining and pooling keep the port order and the two selected ports", async ({
  page,
}) => {
  await page.goto(route);
  const marks = page.locator("#quay [data-port]");
  const codes = () =>
    marks.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-port")),
    );
  const order = await codes();
  expect(order).toHaveLength(71);
  await page.locator("#port").selectOption("IT_0ITCVV");
  const pair = page.locator("#comparison");
  await expect(pair).toContainText("Civitavecchia");
  await expect(pair).toContainText("Varna");
  // More empty TEU arrive, but a larger fraction of departures are empty.
  for (const value of ["21,354", "11,479", "15.81%", "27.05%"])
    await expect(pair).toContainText(value);
  await page.locator("#peer").selectOption("DE_1DEHAM");
  await page.locator("#overall").click();
  await expect(page.locator("#overall")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#pooled").click();
  expect(await codes()).toEqual(order);
  await page.reload();
  await expect(page.locator("#port")).toHaveValue("IT_0ITCVV");
  await expect(page.locator("#peer")).toHaveValue("DE_1DEHAM");
  await expect(page.locator("#overall")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#pooled")).toHaveAttribute("aria-pressed", "true");
  await expect(pair).toContainText("Hamburg");
});

test("hovering another port leaves the pinned values together", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route + "?port=ES_2ESHUV");
  const pinned = page.locator("#comparison");
  await expect(pinned).toContainText("Huelva");
  await page.locator('#quay [data-port="IT_0ITLIV"]').hover();
  await expect(page.locator("#inspect")).toContainText(/Livorno.*504,606 TEU/);
  for (const value of ["Huelva", "152,460", "72.55%", "23.51%"])
    await expect(pinned).toContainText(value);
  await expect(pinned).not.toContainText("Livorno");
  await page.locator('#quay [data-port="IT_0ITLIV"]').click();
  await expect(page.locator("#first")).toContainText("Livorno");
});

test("fixed cohorts survive year changes, history and reload", async ({
  page,
}) => {
  await page.goto(route);
  await page.locator("#pooled").click();
  await page.locator("#history").click();
  await expect(page.locator("#tide")).toBeVisible();
  await expect(page.locator("#sample")).toContainText("58 ports");
  await expect(page.locator("#annual-size")).toContainText("71 ports");
  await expect(page.locator("#intro")).toContainText(/20\.45%.*58 ports/);
  await expect(page.locator("#finding")).toContainText(/2022.*2024/s);
  await expect(page.locator("#summary .current")).toContainText(
    /16\.73%.*24\.28%/s,
  );
  await openPortFilters(page);
  await page.locator("#year").press("Home");
  await expect(page.locator("#year-value")).toHaveText("2017");
  await expect(page.locator("#sample")).toContainText("58 ports");
  await expect(page.locator("#annual-size")).toContainText("65 ports");
  await expect(page.locator("#summary .current")).toContainText(
    /18\.26%.*14\.51%/s,
  );
  await page.locator("#equal").click();
  await expect(page.locator("#summary .current")).toContainText(
    /23\.66%.*18\.92%/s,
  );
  await page.goBack();
  await expect(page.locator("#year")).toHaveValue("2017");
  await expect(page.locator("#pooled")).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await page.reload();
  await expect(page.locator("#tide")).toBeVisible();
  await expect(page.locator("#summary .current")).toContainText(
    /23\.66%.*18\.92%/s,
  );
  await page.locator('#tide [data-year="2022"]').click();
  await expect(page.locator("#summary .current")).toContainText(
    /21\.90%.*20\.88%/s,
  );
  await page.locator("#pooled").click();
  expect(await exportedText(page)).toMatch(/16\.27%.*18\.63%/s);
});

test("a single port, an empty panel and an empty sample stay distinct", async ({
  page,
}) => {
  await page.goto(route + "?country=BE&port=BE_0BE003");
  await expect(page.locator("#comparison")).toContainText("Antwerp-Bruges");
  await expect(page.locator("#peer")).toBeHidden();
  await page.locator("#history").click();
  await expect(page.locator("#tide [data-year]")).toHaveCount(0);
  await expect(page.locator("#finding")).toContainText(
    "No port qualifies every year",
  );
  await page.locator("#annual").click();
  await openPortFilters(page);
  await page.locator("#country").selectOption("RO");
  await page.locator("#floor").selectOption("1000000");
  await expect(page.locator("#port")).toHaveValue("");
  await expect(page.locator("#finding")).toContainText("No ports qualify");
  await expect(page.locator("#view-svg")).toBeDisabled();
  await expect(page.locator("#summary")).not.toContainText(
    /NaN|Infinity|0\.00%/,
  );
  await page.locator("#reset").click();
  await expect(page.locator("#country")).toHaveValue("");
  await expect(page.locator("#quay [data-port]")).toHaveCount(71);
});

test("an outdated link keeps the eligible pin and discloses rejected selections", async ({
  page,
}) => {
  // Caniçal is outside the Spanish sample. The requested year predates this edition.
  await page.goto(
    route +
      "?year=2010&country=ES&port=ES_2ESALC&peer=PT_0PTCNL&sha256=" +
      "0".repeat(64),
  );
  const notice = page.locator("#notice");
  await expect(notice).toContainText(/different edition.*unavailable/s);
  await expect(page.locator("#year")).toHaveValue("2025");
  await expect(page.locator("#port")).toHaveValue("ES_2ESALC");
  await expect(page.locator("#comparison")).not.toContainText("Caniçal");
  await page.locator("#pooled").click();
  await expect(notice).toBeHidden();
  const params = new URL(page.url()).searchParams;
  expect(params.has("peer")).toBe(false);
  expect(params.get("sha256")).toBe(
    await page.locator("#snapshot").getAttribute("data-sha256"),
  );
  await page.goBack();
  await expect(notice).toBeVisible();
});

async function exportedText(page: Page) {
  return (await svgContents(page, "#view-svg")).text;
}

test("Spain’s weighting reversal and threshold sensitivity travel with the chart", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.goto(route + "?country=ES&year=2018");
  await expect(page.locator("#intro")).toContainText(
    /Spain.*2018.*23\.54%.*12 ports.*34\.13%/,
  );
  await page.locator("#spain").click();
  await expect(page.locator("#country")).toHaveValue("ES");
  await expect(page.locator("#finding")).toContainText(
    "Valencia · ES and Algeciras · ES handled 59%",
  );
  await expect(page.locator("#reversal")).toContainText("9 of 13");
  await expect(page.locator("#summary .alternative")).toContainText(
    /24\.00%.*25\.08%/s,
  );
  await expect(page.locator("#summary .current")).toContainText(
    /40\.30%.*22\.86%/s,
  );
  await page.locator("#pooled").click();
  for (const [floor, count, inbound, outbound] of [
    ["100000", 13, "24.00%", "25.08%"],
    ["250000", 9, "22.38%", "25.55%"],
  ] as const) {
    await openPortFilters(page);
    await page.locator("#floor").selectOption(floor);
    await page.locator("#view-share").click();
    const url = new URL(await page.locator("#view-link").inputValue());
    expect(url.searchParams.get("country")).toBe("ES");
    expect(url.searchParams.get("weight")).toBe("pooled");
    expect(url.searchParams.get("year")).toBe("2025");
    expect(url.searchParams.get("sha256")).toBe(
      await page.locator("#snapshot").getAttribute("data-sha256"),
    );
    expect(url.searchParams.get("edition")).toBe("2017-2025");
    await page.goto(url.href);
    await expect(page.locator("#floor")).toHaveValue(floor);
    await expect(page.locator("#quay [data-port]")).toHaveCount(count);
    const svg = await exportedText(page);
    for (const text of [
      "Spain",
      "Eurostat",
      inbound,
      outbound,
      "country=ES",
      "weight=pooled",
    ])
      expect(svg).toContain(text);
    await expect(page.locator("#summary .current")).toContainText(inbound);
    await expect(page.locator("#summary .current")).toContainText(outbound);
  }
  await page.locator("#equal").click();
  await expect(page.locator("#summary .current")).toContainText(
    /27\.31%.*27\.76%/s,
  );
  await expect(page.locator("#reversal")).toBeHidden();
});

test("quarterly records distinguish missing years, no traffic and a one-sided rate", async ({
  page,
}) => {
  await page.goto(route + "?scope=all&floor=0&year=2019&port=NO_0NOHRD");
  await page.locator("#quarters summary").click();
  const quarter = (label: string) =>
    page
      .locator("#quarters table")
      .first()
      .locator("tr")
      .filter({ hasText: label })
      .locator("td");
  await expect(quarter("2019 Q2")).toHaveText(["100.00%", "—", "2"]);
  await expect(quarter("2019 Q3")).toHaveText(["—", "—", "0"]);
  await expect(quarter("2025")).toHaveText(["No complete year"]);
  await openPortFilters(page);
  await page.locator("#year").press("End");
  await expect(page.locator("#port")).toHaveValue("");
  await expect(page.locator("#notice")).toBeVisible();
  await expect(page.locator("#quarters")).toBeHidden();
  await expect(page.locator("#quay [data-port]")).toHaveCount(181);
});

test("narrow columns have a keyboard alternative and quarterly figures stay intact", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route + "?weight=pooled");
  await page.getByRole("link", { name: "Find a port" }).click();
  const port = page.getByLabel("Find a port");
  await expect(port).toBeFocused();
  await port.selectOption("IT_0ITCVV");
  await page.locator("#quarters summary").click();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const region = page.getByRole("region", { name: "Civitavecchia · IT" });
  const row = region.locator("tbody tr").first();
  await expect(row.locator("td")).toHaveText(["0.00%", "34.84%", "28,450"]);
  const yearLines = await row.locator("th").evaluate((cell) => {
    const range = document.createRange();
    range.setStart(cell.firstChild!, 0);
    range.setEnd(cell.firstChild!, 4);
    return range.getClientRects().length;
  });
  expect(yearLines).toBe(1);
  const lines = await row.locator("td").evaluateAll((cells) =>
    cells.map((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return range.getClientRects().length;
    }),
  );
  expect(lines).toEqual([1, 1, 1]);
  await region.evaluate(
    (element) => (element.scrollLeft = element.scrollWidth),
  );
  const total = await row.locator("td").last().boundingBox();
  expect(total!.x + total!.width).toBeLessThanOrEqual(390);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.locator("#history").click();
  await expect(page.locator("#find-port")).toBeHidden();
});

test("extended names and open tables fit on small screens", async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route + "?scope=all&floor=0&country=NO&port=NO_0NOGVL");
  await expect(page.locator("#comparison")).toContainText("Voldsfjorden");
  await openPortFilters(page);
  await page.locator("#register summary").click();
  await page.locator("#quarters summary").click();
  await page.evaluate(() => document.fonts.ready);
  if (browserName === "chromium") await expectAccessible(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const register = page.locator("#register .scroll");
  await register.evaluate(
    (element) => (element.scrollLeft = element.scrollWidth),
  );
  const firstRow = register.locator("tbody tr").first();
  const label = await firstRow.getByRole("rowheader").boundingBox();
  const total = await firstRow.getByRole("cell").last().boundingBox();
  expect(label!.x).toBeGreaterThanOrEqual(0);
  expect(label!.x + label!.width).toBeLessThanOrEqual(total!.x + 1);
  expect(total!.x + total!.width).toBeLessThanOrEqual(320);
  const figures = page.locator("#first span:last-child");
  await expect(figures).toHaveCount(2);
  // A grid track can collapse to one digit without making the page scroll.
  const splitNumbers = await figures.evaluateAll((labels) =>
    labels.flatMap((label) => {
      const range = document.createRange();
      const text = label.firstChild!;
      return [...text.textContent!.matchAll(/[0-9,]+/g)]
        .filter((match) => {
          range.setStart(text, match.index);
          range.setEnd(text, match.index + match[0].length);
          return range.getClientRects().length > 1;
        })
        .map((match) => match[0]);
    }),
  );
  expect(splitNumbers).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test.describe("suggested port labels", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("the labels open the suggested contrast and columns find the closest share", async ({
    page,
  }) => {
    await page.goto(route + "?year=2022");
    const annotations = page.locator("#quay [data-example] text");
    const pair = page.locator("#comparison h3");
    for (const label of ["Lübeck", "Burgas"]) {
      const annotation = annotations.filter({ hasText: label });
      await annotation.tap();
      await expect(pair).toHaveText(["Lübeck · DE", "Burgas · BG"]);
      await page.goBack();
    }
    await page.locator('#quay [data-port="BG_0BGBOJ"] .berth').click();
    await expect(pair).toHaveText(["Burgas · BG", /Fredericia/]);
  });
});

test("a pinned comparison exports both directions as visible PNG marks", async ({
  page,
}) => {
  await page.goto(route);
  const example = page.locator("#example");
  await expect(example).toBeInViewport();
  const quay = page.locator("#quay svg");
  const bottom = await quay
    .locator("text")
    .filter({ hasText: "Caniçal" })
    .boundingBox();
  const bounds = await quay.boundingBox();
  expect(bottom!.y + bottom!.height).toBeLessThanOrEqual(
    bounds!.y + bounds!.height,
  );
  await example.click();
  const pair = page.locator("#comparison");
  await expect(pair).toContainText("Alicante");
  await expect(pair).toContainText("Caniçal");
  const svg = await exportedText(page);
  for (const name of ["Alicante", "Caniçal", "65.43%", "78.73%"])
    expect(svg).toContain(name);
  const image = await viewPixels(page);
  const marks = await image.evaluate(({ data: pixels, width }) => {
    let teal = 0,
      red = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 1] > pixels[i] + 60 && pixels[i + 2] > pixels[i] + 60)
        teal++;
      if (pixels[i] > pixels[i + 1] + 60 && pixels[i] > pixels[i + 2] + 60)
        red++;
    }
    return { teal, red, width };
  });
  expect(marks.width).toBe(1200);
  expect(marks.teal).toBeGreaterThan(1000);
  expect(marks.red).toBeGreaterThan(1000);
});

test("Back cancels an unwritten year change", async ({ page }) => {
  await page.clock.install();
  await page.goto(route);
  const original = page.url();
  await openPortFilters(page);
  await page.locator("#country").selectOption("ES");
  await expect(page.locator("#sample")).toContainText("13 ports");
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  );
  await page.locator("#year").evaluate((input: HTMLInputElement) => {
    input.value = "2022";
    input.dispatchEvent(new Event("input"));
    history.back();
  });
  await expect(page.locator("#sample")).toContainText("71 ports");
  await page.clock.fastForward(500);
  await expect(page.locator("#year")).toHaveValue("2025");
  await expect(page).toHaveURL(original);
  await page.reload();
  await expect(page.locator("#view-tools")).toBeVisible();
  await expect(page.locator("#sample")).toContainText("71 ports");
  await expect(page.locator("#year")).toHaveValue("2025");
});
