import { downloadBytes, viewPixels } from "./download";
import { expect, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { projects, test } from "./site";

const route = projects.find(({ id }) => id === "figaro")!.slug;
const estonia = route + "?industry=C26&year=2024&view=connections&producer=EE";
const ticket = (page: Page) => page.locator("#direct, #home, #eu, #away, #tax");
const electronics = ["€19.59", "€7.12", "€34.15", "€36.49", "€2.65"];

test.describe("static opening", () => {
  test.use({ javaScriptEnabled: false });

  test("the opening identifies the vehicle accounts even on a shared link", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(estonia);
    await expect(page.locator("#view-static")).toBeVisible();
    await expect(page.locator("button:enabled:visible")).toHaveCount(0);
    await expect(page.locator("#scope")).toContainText(/Motor vehicles.*2024/);
    await expect(page.locator("#answer")).toContainText(
      /equal weight.*46\.93.*50\.14.*2\.93 net taxes/,
    );
    await page.locator("#weighting summary").click();
    await expect(page.locator("#weights td:last-child")).toHaveText([
      "€58.28",
      "€39.56",
      "€2.17",
    ]);
    await expect(page.locator("#weights td strong")).toHaveText([
      "€58.28",
      "€50.14",
    ]);
    await expect(page.locator("#chart .tape i")).toHaveCount(108);
    await expect(page.locator(".legend button")).toHaveText([
      "Producer",
      "Home suppliers",
      "Other EU",
      "Outside EU",
    ]);
    await expect(ticket(page)).toHaveText([
      "€25.33",
      "€21.60",
      "€27.59",
      "€22.55",
      "€2.93",
    ]);
    await expect(page.locator("#accounts tbody tr")).toHaveCount(27);
    const row = (code: string) =>
      page.locator(`#accounts tr:has([data-country="${code}"])`);
    await expect(row("AT")).toContainText(
      /23\.17.*13\.76.*39\.94.*21\.13.*36\.93.*76\.87/s,
    );
    await expect(row("ES")).toContainText(
      /18\.12.*34\.36.*22\.07.*23\.37.*52\.47.*74\.54/s,
    );
  });
});

test("the collection opens a breakdown with selectable countries and contributions", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.locator("article.label")).toContainText(/€47.*€58/s);
  await page.getByRole("link", { name: /^The Second Label / }).click();
  await expect(page.locator("#view-tools")).toBeVisible();
  const weighting = page.locator("#weighting");
  await page.locator("#answer").scrollIntoViewIfNeeded();
  await expect(weighting.locator("summary")).toBeInViewport();
  await weighting.locator("summary").press("Enter");
  await expect(weighting.getByText("€58.28")).toBeVisible();
  await page.locator('#chart [data-producer="AT"]').click();
  await expect(weighting).toBeHidden();
  await expect(page.locator("#producer")).toHaveValue("AT");
  await expect(ticket(page)).toHaveText([
    "€23.17",
    "€13.76",
    "€39.94",
    "€21.13",
    "€2.00",
  ]);
  const part = page.locator('button[data-part="eu"]');
  await part.press("Enter");
  await expect(part).toBeFocused();
  await expect(part).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#focus")).toContainText("Other EU");
  await page.locator("#connections").click();
  await expect(page.locator("#producer")).toHaveValue("AT");
  await page.locator("#fold").click();
  await expect(part).toHaveAttribute("aria-pressed", "true");
  await page.locator("#reset").click();
  await expect(page.locator("#producer")).toHaveValue("");
  await expect(part).toHaveAttribute("aria-pressed", "false");
});

test("changing industry updates the leading contributors and distinguishes a domestic origin", async ({
  page,
}) => {
  // Older browsers have Web Crypto but no Uint8Array.toHex.
  await page.addInitScript(() =>
    Object.defineProperty(Uint8Array.prototype, "toHex", { value: undefined }),
  );
  await page.goto(route);
  await page.locator("#connections").click();
  const leaders = page.locator("#leaders");
  await expect(leaders).toContainText(
    /Germany.*20 of 27.*China.*3 of 27.*United States.*2 of 27/s,
  );
  await page.locator("#industry").selectOption("C13-15");
  await expect(leaders).toContainText(
    /China.*10 of 27.*Germany.*9 of 27.*United States.*3 of 27/s,
  );
  const germany = page.locator('#chart [data-origin="DE"] circle').last();
  if (test.info().project.use.hasTouch) await germany.tap();
  else await germany.click();
  await expect(page.locator("#origin")).toHaveValue("DE");
  await expect(page.locator("#chart .silk")).toHaveCount(26);
  await expect(
    page.locator('#accounts tr:has([data-country="DE"]) td').last(),
  ).toHaveText("Home");
});

test("a shared contributor trace preserves the producer, year, sort and history", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.goto(estonia);
  await expect(page.locator("#leaders")).toContainText(
    /China.*11\.69.*Finland.*5\.43/s,
  );
  await expect(page.locator("#residual")).toContainText("€8.40");
  await expect(page.locator("#detail")).toContainText("€1.50bn");
  await page.locator("#breakdown summary").click();
  await expect(page.locator("#origins tbody tr")).toHaveCount(48);
  await expect(page.locator("#origins tbody tr").first()).toContainText(
    /China.*11\.69/,
  );
  await expect(page.locator("#origins tbody")).not.toContainText(
    /Estonia|Rest of the world/,
  );
  await page.locator("#origin").selectOption("CN");
  const focus = page.locator("#focus");
  await expect(focus).toHaveText("China → Estonia · €11.69");
  await expect(ticket(page)).toHaveText(electronics);
  await page.locator("#year").selectOption("2023");
  await expect(focus).toHaveText("China → Estonia · €12.28");
  await page.goBack();
  await expect(focus).toHaveText("China → Estonia · €11.69");
  await page.goForward();
  await expect(focus).toHaveText("China → Estonia · €12.28");
  const sort = page.locator('[data-sort="origin"]');
  await sort.press("Enter");
  await expect(sort).toBeFocused();
  const order = await page.locator("#accounts tbody th").allTextContents();
  await page.locator("#view-share").click();
  await expect(page.locator("#view-link")).toBeVisible();
  const link = new URL(await page.locator("#view-link").inputValue());
  expect(Object.fromEntries(link.searchParams)).toMatchObject({
    industry: "C26",
    year: "2023",
    producer: "EE",
    view: "connections",
    origin: "CN",
    sort: "origin",
    edition: "2026",
    sha256: await page.locator("#snapshot").getAttribute("data-sha256"),
  });
  await page.goto(link.href);
  await expect(focus).toHaveText("China → Estonia · €12.28");
  await expect(page.locator("#accounts tbody th")).toHaveText(order);
  await page.reload();
  await expect(focus).toHaveText("China → Estonia · €12.28");
});

test("on a narrow screen the ledger returns keyboard focus to the selected account", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route + "?industry=C26&view=connections");
  await expect(page.locator("#scope")).toContainText("electronics");
  await page.locator('#accounts [data-country="EE"]').press("Enter");
  await expect(page.locator("#producer")).toBeFocused();
  await expect(ticket(page)).toHaveText(electronics);
  await expect(page.locator("#chart .silk")).toHaveCount(31);
  await expectAccessible(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("a traced account travels with the SVG and its connections remain visible in the PNG", async ({
  page,
}) => {
  await page.goto(estonia + "&origin=CN");
  await expect(page.locator("#focus")).toHaveText("China → Estonia · €11.69");
  const source = (await downloadBytes(page, "#view-svg")).toString();
  const exported = await page.evaluate((source) => {
    const svg = new DOMParser().parseFromString(source, "image/svg+xml");
    if (svg.querySelector("parsererror")) throw Error("Invalid SVG");
    return {
      text: Array.from(
        svg.querySelectorAll("text"),
        (node) => node.textContent,
      ).join(" "),
      links: svg.querySelectorAll(".silk").length,
    };
  }, source);
  expect(exported.links).toBe(27);
  for (const label of [
    "Estonia",
    "China",
    "€11.69",
    "Eurostat",
    "2026",
    ...electronics,
  ])
    expect(exported.text).toContain(label);
  expect(source).toContain("origin=CN");
  const image = await viewPixels(page);
  const marks = await image.evaluate(({ data: pixels, width }) => {
    let lavender = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (
        pixels[i + 2] > pixels[i] + 20 &&
        pixels[i] > pixels[i + 1] + 12 &&
        pixels[i + 2] > 140
      )
        lavender++;
    return { width, lavender };
  });
  expect(marks.width).toBe(1200);
  expect(marks.lavender).toBeGreaterThan(3000);
});

test("compare all industries and return to the chart without losing keyboard focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route);
  await page.locator("#industries summary").click();
  const textile = page.locator('[data-industry="C13-15"]');
  await expect(textile).toContainText(/37\.50.*China.*10 of 27/s);
  await expect(page.locator("#comparison button")).toHaveCount(9);
  await textile.press("Enter");
  await expect(page.locator("#industry")).toBeFocused();
  await expect(page.locator("#industry")).toBeInViewport();
  await expect(page.locator("#answer")).toContainText("€37.50");
  await page.locator("#switch").press("Enter");
  await expect(page.locator("#connections")).toBeFocused();
  await expect(page.locator("#connections")).toBeInViewport();
  await expect(page.locator("#answer")).toContainText(
    "China leads in 10 of 27",
  );
  await expect(page.locator("#residual")).toContainText("20 of 27");
  await page.locator("#producer").selectOption("LT");
  await expect(page.locator("#comparison-note")).toContainText("Lithuania");
  await page.locator('[data-industry="C10-12"]').click();
  await expect(page.locator("#answer")).toContainText(
    "Poland leads among named foreign contributors with €4.71",
  );
  await expect(page.locator("#residual")).toContainText("€5.27");
  await expect(page.locator("#tax")).toHaveText("-€1.97");
  await page.locator(".scroll").evaluate((el) => {
    el.scrollIntoView();
    el.scrollLeft = el.scrollWidth;
  });
  await expect(page.locator('#accounts [data-country="AT"]')).toBeInViewport();
});

test("adding the comparison strips keeps keyboard focus in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(route + "?pin=ES&cut=direct");
  const row = page.locator("#strip-RO");
  await row.press("Enter");
  await expect(page.locator("#paired")).toBeVisible();
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport({ ratio: 1 });
});

test("enlarged text keeps the example answer in sight", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(route);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.locator("#example").press("Enter");
  await expect(page.locator("#answer")).toBeInViewport({ ratio: 1 });
  await expect(page.locator('button[data-cut="direct"]')).toBeInViewport();
});

test("the pinned comparison stays in sight and the worked example names its industry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(route);
  await page.locator("#example").click();
  await expect(page.locator("#paired")).toBeInViewport({ ratio: 1 });
  await page.locator("#industry").selectOption("C21");
  await page.locator('button[data-cut="withinEU"]').click();
  await expect(page.locator("#paired b")).toHaveText(["€83.14", "€83.28"]);
  const example = page.locator("#boundaries");
  await expect(example.locator("summary")).toContainText(
    "Motor vehicles, 2024",
  );
  await expect(example.locator("table")).toBeHidden();
  await example.locator("summary").click();
  await expect(example.locator("table")).toContainText("€74.54");
});

test("the boundary moves through the same accounts and the pair survives Connections", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route + "?view=chords&producer=AT");
  await expect(page.locator("#notice")).toBeHidden();
  await expect(page.locator("#example")).toBeInViewport();
  await page.locator("#example").press("Enter");
  await expect(page.locator("#scope")).toBeInViewport();
  await expect(page.locator("button[data-cut]")).toHaveText([
    "Producer only",
    "All domestic firms",
    "All EU firms",
  ]);
  const rows = page.locator(".strip");
  const order = await rows.evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute("data-producer")),
  );
  for (const [cut, at, es, segment] of [
    ["direct", "€23.17", "€18.12", 1],
    ["domestic", "€36.93", "€52.47", 2],
    ["withinEU", "€76.87", "€74.54", 3],
  ] as const) {
    await page.locator(`button[data-cut="${cut}"]`).press("Enter");
    await expect(page.locator("#answer")).toContainText(
      `Austria ${at} / Spain ${es}`,
    );
    await expect(page.locator("#paired b")).toHaveText([at, es]);
    await expect(page.locator("#paired")).toBeInViewport({ ratio: 1 });
    expect(
      await rows.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-producer")),
      ),
    ).toEqual(order);
    await expect
      .poll(() =>
        rows.evaluateAll(
          (nodes, index) =>
            Math.max(
              ...nodes.map((node) => {
                const track = node
                  .querySelector(".track")!
                  .getBoundingClientRect();
                const band = node.querySelectorAll("i")[index - 1];
                const edge = band.getBoundingClientRect().right;
                return Math.abs(edge - track.x - track.width / 2);
              }),
            ),
          segment,
        ),
      )
      .toBeLessThan(1);
  }
  await page.locator('[data-highlight="away"]').press("Enter");
  await expect(page.locator("#measure")).toHaveText("Outside EU");
  await expect(page.locator('.strip[data-producer="AT"] b')).toHaveText(
    "€21.13",
  );
  await page.keyboard.press("Tab");
  await expect(page.locator("#skip-strips")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#producer")).toBeFocused();
  await page.locator('[data-highlight="away"]').press("Enter");
  await page.locator("#order").selectOption("country");
  await page.locator("#connections").click();
  await expect(page.locator(".wheel")).toBeVisible();
  await expect(page.locator("#pin")).toBeHidden();
  await page.reload();
  await page.locator("#fold").click();
  await expect(page.locator("#pin")).toHaveValue("ES");
  await expect(rows.first()).toHaveAttribute("data-producer", "AT");
  await expect(page.locator("#pin-withinEU")).toHaveText("€74.54");
  const svg = (await downloadBytes(page, "#view-svg")).toString();
  expect(svg).toContain("pin=ES&amp;cut=withinEU&amp;order=country");
  expect(svg).toContain("€76.87");
  expect(svg).toContain("€74.54");
  await rows.first().press("Enter");
  await expect(rows.first()).toBeFocused();
  await expect(page.locator("#producer")).toHaveValue("");
  await page.goBack();
  await expect(page.locator("#producer")).toHaveValue("AT");
  await expectAccessible(page);
});

test("nested table labels activate controls and negative taxes stay in the comparison column", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(route + "?industry=C10-12&pin=LT");
  await page.locator('[data-sort="country"] span').first().click();
  await expect(page.locator("#accounts thead th").first()).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await page.locator('#accounts [data-country="EE"] span').click();
  await expect(page.locator("#producer")).toHaveValue("EE");
  await page.setViewportSize({ width: 320, height: 820 });
  await expect(page.locator("#pin-tax")).toHaveText("-€1.97");
  const edge = async (id: string) =>
    page.locator(id).evaluate((node) => node.getBoundingClientRect().right);
  expect(await edge("#pin-tax")).toBeCloseTo(await edge("#pin-direct"), 0);
  expect(await edge("#tax")).toBeLessThan(await edge("#pin-tax"));
});

test("keyboard selection from a long ranking keeps the contributor and result in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(route + "?view=connections&origin=ME");
  const last = page.locator("#leaders button").last();
  await last.scrollIntoViewIfNeeded();
  await last.press("Enter");
  await expect(page.locator("#producer")).toBeFocused();
  await expect(page.locator("#producer")).toBeInViewport();
  await expect(page.locator("#focus")).toBeInViewport();
});

test("the wheel lists every producer and keeps the excluded group beside the result", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(route + "?view=connections");
  await page.locator("#links summary").press("Enter");
  const table = page.locator("#link-table");
  await expect(table.locator("tbody tr")).toHaveCount(27);
  await expect(
    table.locator("tr").filter({ hasText: "China" }).getByRole("button"),
  ).toHaveText(["Cyprus", "Greece", "Malta"]);
  await expect(table.getByRole("cell").first()).toHaveAccessibleName(
    "China €3.11 Rest of world €15.32",
  );
  await table.getByRole("button", { name: "Cyprus" }).press("Enter");
  await expect(page.locator("#answer")).toBeFocused();
  await expect(page.locator("#answer")).toBeInViewport();
  await expect(page.locator("#residual")).toBeInViewport();
  await expect(page.locator("#spoken")).toContainText(
    /China leads among named foreign contributors.*3\.11.*15\.32/,
  );
  await page.keyboard.press("Tab");
  await expect(page.locator("#links summary")).toBeFocused();
  await page.locator("#origin").selectOption("DE");
  await expect(table.locator("tbody tr")).toHaveCount(26);
  await expect(table.getByRole("button", { name: "Germany" })).toHaveCount(0);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expectAccessible(page);
});
