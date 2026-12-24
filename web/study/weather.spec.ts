import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const lanveoc = "29120001";
const pleyber = "29163003";
const brehat = "22016001";

async function openStudy(page: Page, query = "") {
  await page.goto("./" + query);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(page.locator("#results")).toBeVisible();
}

async function customize(page: Page) {
  if (!(await page.locator("#station").isVisible()))
    await page.locator("#customize summary").click();
}

async function chooseStation(page: Page, id: string) {
  await customize(page);
  await page.locator("#station").selectOption(id);
}

test("a later start cannot recover a morning that required leaving earlier", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".bin")) requests.push(request.url());
  });
  await openStudy(page);
  const answer = page.locator("#answer strong");
  await expect(answer).toHaveText(["90", "103", "121"]);
  await expect(page.locator("#answer span")).toHaveText([
    "À 10 h",
    "De 9 h à 11 h",
    "De 9 h à 15 h",
  ]);
  await expect(page.locator("#detail")).toContainText(
    "Départs au sec de 9 h à 9 h 30",
  );
  await expect(page.locator("#curve")).toContainText("12 h 24 · 95 jours");
  await expect(page.locator("#explain")).toContainText(
    "de 95 à 121 jours au sec, soit 26 jours de plus",
  );
  await page.locator('#calendar [data-date="2008-01-15"]').click();
  await expect(page.locator("#detail")).toContainText(/9\s*(h|:)\s*30/);
  await page.locator("#later").check();
  await expect(answer).toHaveText(["90", "97", "121"]);
  await page.locator("#year").selectOption("2023");
  await page.locator('#calendar [data-date="2023-01-16"]').click();
  await expect(page.locator("#detail")).toContainText("En partant à 11 h");
  await page.locator("#flex").selectOption("any");
  await expect(page.locator("#detail")).not.toContainText("En partant à");
  await expect(page.locator("#detail")).toContainText(/11\s*(h|:)\s*06/);
  await page.locator("#best").click();
  await expect(page.locator("#departure")).toHaveValue("744");
  await expect(answer.first()).toHaveText("95");
  await page.locator("#departure").press("ArrowLeft");
  await expect(page.locator("#departure")).toHaveValue("738");
  await customize(page);
  await page.locator("#duration").selectOption("360");
  await expect(page.locator("#departure")).toHaveValue("720");
  expect(requests).toHaveLength(1);
});

test("selecting the same time or day twice preserves the previous history entry", async ({
  page,
}) => {
  await openStudy(page);
  const best = page.locator("#best");
  await best.click();
  await expect(best).toHaveAttribute("aria-disabled", "true");
  await best.focus();
  await page.keyboard.press("Enter");
  await page.goBack();
  await expect(page.locator("#departure")).toHaveValue("600");
  const day = page.locator("#calendar [aria-pressed=true]");
  const initial = (await day.getAttribute("data-date"))!;
  const next = page
    .locator(`#calendar button:not([data-date="${initial}"])`)
    .first();
  await next.click();
  await expect(day).not.toHaveAttribute("data-date", initial);
  await next.click();
  await page.goBack();
  await expect(day).toHaveAttribute("data-date", initial);
});

test("a failed deep link separates the three scores in the labelled example", async ({
  page,
}) => {
  await page.route("**/stations/29163003.*.bin", (route) => route.abort());
  await page.goto("./?station=29163003");
  await expect(page.locator("#results")).toBeHidden();
  await expect(page.locator("#fallback")).toHaveText(
    /Exemple initial.*90 sur 140 · .*103 sur 140 · .*121 sur 140/,
  );
});

test("reloading a shared date restores the day and changing stations supports Back and Forward", async ({
  page,
}) => {
  await openStudy(page);
  await page.locator('#calendar [data-date="2008-01-15"]').click();
  await page.locator("#later").check();
  await expect(page).toHaveURL(/jour=2008-01-15/);
  await expect(page).toHaveURL(/retard=1/);
  await page.reload();
  await expect(page.locator("#calendar [aria-pressed=true]")).toHaveAttribute(
    "data-date",
    "2008-01-15",
  );
  await expect(page.locator("#later")).toBeChecked();
  await chooseStation(page, pleyber);
  await expect(page).toHaveURL(/station=29163003/);
  await page.goBack();
  await expect(page.locator("#station")).toHaveValue(lanveoc);
  await expect(page.locator("#later")).toBeChecked();
  await page.goForward();
  await expect(page.locator("#station")).toHaveValue(pleyber);
  await customize(page);
  await page.locator("#reset").click();
  await expect(page.locator("#station")).toHaveValue(lanveoc);
  await expect(page.locator("#later")).not.toBeChecked();
});

test("comparison counts use shared dates and disappear below the coverage threshold", async ({
  page,
}) => {
  await openStudy(page);
  await page.locator("#compare").selectOption(pleyber);
  const pair = page.locator("#pair");
  await expect(pair).toContainText("132");
  for (const n of [85, 98, 114]) await expect(pair).toContainText(String(n));
  await chooseStation(page, brehat);
  await expect(pair).toContainText("111");
  await expect(pair).toContainText("Comparaison indisponible");
  await expect(pair.locator("table")).toBeHidden();
  await expect(page.locator("#compare")).toHaveValue(pleyber);
});

test("a late station response cannot replace a newer selection", async ({
  page,
}) => {
  await openStudy(page);
  const pending = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  await page.route("**/stations/29163003.*.bin", async (route) => {
    await pending.promise;
    await route.continue();
    finished.resolve();
  });
  const request = page.waitForRequest("**/stations/29163003.*.bin");
  await chooseStation(page, pleyber);
  await request;
  await expect(page.locator("#results")).toBeHidden();
  await chooseStation(page, lanveoc);
  await expect(page.locator("#results")).toBeVisible();
  pending.resolve();
  await finished.promise;
  await expect(page.locator("#station")).toHaveValue(lanveoc);
  await expect(page.locator("#answer")).toContainText("103");
  await expect(page.locator("#problem")).toBeHidden();
});

for (const failure of ["offline", "damaged"]) {
  test(`${failure} station data cannot borrow the previous answer and can be retried`, async ({
    page,
  }) => {
    await openStudy(page);
    await page.route(
      "**/stations/29163003.*.bin",
      async (route) => {
        if (failure === "offline") return route.abort();
        const response = await route.fetch();
        const body = await response.body();
        body[0] ^= 1;
        await route.fulfill({ response, body });
      },
      { times: 1 },
    );
    await chooseStation(page, pleyber);
    await expect(page.locator("#problem")).toBeVisible();
    await expect(page.locator("#results")).toBeHidden();
    await page.locator("#retry").click();
    await expect(page.locator("#results")).toBeVisible();
    await expect(page.locator("#problem")).toBeHidden();
    await expect(page.locator("#station")).toHaveValue(pleyber);
    await expect(page.locator("#period")).toContainText("132 sur 140");
  });
}

test("the exported files show the chosen day, departure rule and station", async ({
  page,
}) => {
  await openStudy(page, "?jour=2008-01-15&retard=1");
  await expect(page.locator("#later")).toBeChecked();
  const download = async (id: string) => {
    const event = page.waitForEvent("download");
    await page.locator(id).click();
    return readFileSync(await (await event).path());
  };
  const svg = (await download("#svg")).toString();
  for (const label of [
    "Lanvéoc",
    "15 janvier 2008",
    "97 / 140",
    "Météo-France",
  ])
    expect(svg).toContain(label);
  const png = await download("#png");
  expect(png.toString("ascii", 1, 4)).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(1200);
});

test("the narrow view keeps results and controls on the page with enlarged text", async ({
  page,
}) => {
  await openStudy(page, "?comparer=29163003");
  await expect(page.locator("#pair")).toContainText("132");
  await customize(page);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const scale of [1, 2]) {
      await page.evaluate((scale) => {
        document.documentElement.style.fontSize = 17 * scale + "px";
      }, scale);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
  }
});

test("Brest’s two positions and an intermittent record have separate denominators", async ({
  page,
}) => {
  await openStudy(page);
  for (const [site, count] of [
    ["29075001-2006", 77],
    ["29075001-2016", 63],
    ["29168001", 102],
  ] as const) {
    await chooseStation(page, site);
    await expect(page.locator("#period")).toContainText(count + " sur 140");
    await expect(page.locator("#supported")).toBeHidden();
    await expect(page.locator("#answer")).toContainText(
      "Trop peu de journées complètes",
    );
    await expect(page.locator("#station")).toHaveValue(site);
  }
});

test("a lone leap day offers a wider period at the same station", async ({
  page,
}) => {
  await openStudy(page, "?date=02-29&jours=1");
  await expect(page.locator("#supported")).toBeHidden();
  await page.locator("#broaden").click();
  await expect(page.locator("#station")).toHaveValue(lanveoc);
  await expect(page.locator("#month")).toHaveValue("2");
  await expect(page.locator("#date")).toHaveValue("26");
  await expect(page.locator("#days")).toHaveValue("7");
  await expect(page.locator("#supported")).toBeVisible();
});

test.describe("static example", () => {
  test.use({ javaScriptEnabled: false });
  test("the initial answer and its site remain identifiable without scripts", async ({
    page,
  }) => {
    await page.goto("./?station=29075001-2006");
    await expect(page.locator("#period")).toContainText("Lanvéoc");
    await expect(page.locator("#answer strong")).toHaveText([
      "90",
      "103",
      "121",
    ]);
    await expect(page.locator("#curve")).toBeVisible();
    await expect(page.locator("#calendar")).toBeVisible();
    await expect(page.locator("#choices")).toBeHidden();
  });
});

test("the larger comparison site reports quality only on the common sample", async ({
  page,
}) => {
  await openStudy(page, "?station=29163003&comparer=29120001");
  const pair = page.locator("#pair");
  await expect(pair.locator("caption")).toContainText("132 dates communes");
  await expect(pair.locator("tbody td:last-child")).toHaveText([
    "85",
    "98",
    "114",
  ]);
  await expect(pair).toContainText(/11[\s,]?880.*11[\s,]?863.*11[\s,]?861/);
});

test("December weeks label both local years and stop at the edition boundary", async ({
  page,
}) => {
  await openStudy(page, "?date=12-30&jours=7");
  const periods = page.locator("#calendar .year");
  await page.locator("#year").selectOption("2006–2007");
  await expect(periods.first().locator("button").last()).toHaveAttribute(
    "data-date",
    "2007-01-05",
  );
  await periods.locator("button").last().click();
  await page.locator("#year").selectOption("2025");
  await expect(periods.last().locator("button")).toHaveCount(2);
  await expect(page.locator("#detail")).toContainText("31 décembre 2025");
  await expect(periods.last().locator("button").last()).toHaveAttribute(
    "data-date",
    "2025-12-31",
  );
});

test("an unsupported site still explains the window on a particular date", async ({
  page,
}) => {
  const query = "?station=29075001-2006&jour=2006-01-11";
  await openStudy(page, query);
  await expect(page.locator("#day-context")).toContainText("De 9 h à 11 h");
  await expect(page.locator("#detail")).toContainText(
    "Aucun départ dans la marge",
  );
  await openStudy(page, query + "&flex=any");
  await expect(page.locator("#day-context")).toContainText("De 9 h à 15 h");
  await expect(page.locator("#detail")).toContainText("Balade de 11 h 54");
});

test("failed comparison keeps the primary and a nearby retry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await openStudy(page, "?jour=2008-01-15");
  await page.route("**/stations/29163003.*.bin", (route) => route.abort(), {
    times: 1,
  });
  await page.locator("#comparison").evaluate((node) => node.scrollIntoView());
  await page.locator("#compare").selectOption(pleyber);
  await expect(page.locator("#retry-pair")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#pair")).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#pair")).toContainText("Pleyber-Christ");
  await expect(page.locator("#answer strong")).toHaveText(["90", "103", "121"]);
  await expect(page.locator("#png")).toBeHidden();
  await page.locator('#calendar [data-date="2008-01-15"]').click();
  await expect(page.locator("#retry-pair")).toBeVisible();
  await page.locator("#retry-pair").click();
  await expect(page.locator("#pair table")).toBeVisible();
  await expect(page.locator("#png")).toBeVisible();
});

test("adjusting the departure reuses the pending comparison", async ({
  page,
}) => {
  await openStudy(page);
  const gate = Promise.withResolvers<void>();
  let requests = 0;
  await page.route("**/stations/29163003.*.bin", async (route) => {
    requests++;
    await gate.promise;
    await route.continue();
  });
  const start = page.waitForRequest("**/stations/29163003.*.bin");
  await page.locator("#compare").selectOption(pleyber);
  await start;
  await page.locator("#departure").press("ArrowRight");
  await page.locator("#departure").press("ArrowRight");
  gate.resolve();
  await expect(page.locator("#pair table")).toBeVisible();
  await expect(page.locator("#departure")).toHaveValue("612");
  expect(requests).toBe(1);
});

test("the week and detail stay together while exploring by keyboard and year", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openStudy(page);
  await page.locator('a[href="#jours"]').click();
  const buttons = page.locator("#calendar button");
  await expect(buttons).toHaveCount(7);
  const detail = page.locator("#detail");
  await expect(detail).toBeInViewport({ ratio: 1 });
  await expect(buttons.last()).toBeInViewport({ ratio: 1 });
  const top = await page.evaluate(() => scrollY);
  await buttons.first().click();
  await buttons.nth(1).focus();
  await page.keyboard.press("ArrowUp");
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(buttons.nth(1)).toBeFocused();
  await expect(detail).toContainText("11 janvier 2008");
  await page.locator("#next").click();
  await expect(detail).toContainText("11 janvier 2009");
  await page.locator("#previous").click();
  await expect(detail).toContainText("11 janvier 2008");
  expect(Math.abs((await page.evaluate(() => scrollY)) - top)).toBeLessThan(3);
  await page.locator("#history summary").click();
  await expect(page.locator("#chronology .year")).toHaveCount(20);
  await expect(page.locator("#chronology .year > div")).toHaveCount(140);
});

test("station history is contextual and quality remains available near the result", async ({
  page,
}) => {
  await openStudy(page);
  await expect(page.locator("#position")).toBeHidden();
  await page.locator("#quality-link").click();
  await expect(page.locator("#quality")).toBeVisible();
  await expect(page.locator("#quality")).toContainText(/12\s?580/);
  await chooseStation(page, "29075001-2016");
  await expect(page.locator("#position")).toContainText("14 décembre 2016");
  await expect(page.locator("#quality")).toContainText("Brest");
  await chooseStation(page, lanveoc);
  await expect(page.locator("#position")).toBeHidden();
});

test("the gain opens a matching day and arrow navigation keeps focus in view at large type", async ({
  page,
}) => {
  await openStudy(page);
  await page.locator("#see-day").click();
  await expect(page.locator("#detail")).toContainText("15 janvier 2008");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "34px"));
  const dates = page.locator("#calendar button");
  await dates.first().focus();
  for (let i = 1; i < 7; i++) await page.keyboard.press("ArrowDown");
  await expect(dates.last()).toBeFocused();
  await expect(dates.last()).toBeInViewport({ ratio: 0.99 });
  await page.locator("#later").check();
  await expect(page.locator("#see-day")).toBeHidden();
});

test("following a section link immediately preserves a pending departure", async ({
  page,
}) => {
  await openStudy(page);
  await page.evaluate(() => {
    const departure = document.querySelector<HTMLInputElement>("#departure")!;
    departure.value = "606";
    departure.dispatchEvent(new Event("input"));
    document.querySelector<HTMLElement>("#quality-link")!.click();
  });
  await expect(page).toHaveURL(/depart=10-06.*#checks$/);
  await expect(page.locator("#quality")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#departure")).toHaveValue("606");
});

test("the visible calendar labels match accessible names alongside a comparison", async ({
  page,
}) => {
  await openStudy(page, "?jour=2023-01-16&comparer=29163003");
  await expect(page.locator("#outside")).toBeVisible();
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
});

test("a link to a split day opens on its separate dry windows", async ({
  page,
}) => {
  await openStudy(page, "?jour=2006-01-15#jours");
  await expect(page.locator("#detail")).toBeInViewport();
  await expect(page.locator("#detail")).toContainText(
    "de 9 h à 9 h 42 ou de 13 h 12 à 13 h 24",
  );
});
