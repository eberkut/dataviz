import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { test } from "./site";
import { path } from "./weather-helpers";
import { production, productionTest } from "./prepared";

const site = production ? "La Rochelle" : "Lanvéoc";

test("the historical result and the quality sensitivity agree before scripts run", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto(path);
    await expect(page.locator("#period")).toContainText(site);
    await expect(page.locator("#answer strong")).toHaveText(
      production ? ["97", "110", "133"] : ["90", "103", "121"],
    );
    const example = page.locator("#detail");
    await expect(example.locator("strong")).toHaveText(["Pluie", "Au sec"]);
    await expect(example.locator("b")).toHaveText(
      production ? "11 janvier 2016" : "15 janvier 2008",
    );
    if (production) {
      await expect(example).toContainText("9 h – 12 h");
      await expect(example.locator("svg path").first()).toHaveAttribute(
        "d",
        /^M30 0h2v10/,
      );
      await expect(page.locator("#intro")).toContainText(
        /97 des 140.*110 jours/,
      );
      await expect(page.locator("#rain-context")).toContainText(
        "58 fois sur 65",
      );
    }
    await expect(page.locator("#quality-link")).toContainText(
      "Sans eux, aucune journée complète",
    );
  } finally {
    await page.close();
  }
});

test("weather answers stay legible and date changes reuse the opening observations", async ({
  page,
  browserName,
}) => {
  const grids: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".bin")) grids.push(r.url());
  });
  await page.goto(path);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await page.evaluate(() => document.fonts.ready);
  const benefit = page.locator("#benefit"),
    note = page.locator("#interpretation");
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const a = await benefit.boundingBox(),
      b = await note.boundingBox();
    expect(a!.y + a!.height).toBeLessThanOrEqual(b!.y);
    const credits = await page
      .locator("#sources p")
      .filter({ hasText: "Météo-France" })
      .boundingBox();
    const downloads = await page
      .locator("#sources p")
      .filter({ hasText: "Méthode détaillée" })
      .boundingBox();
    expect(credits!.y + credits!.height).toBeLessThanOrEqual(downloads!.y);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.locator("#quality-link").click();
  await expect(page.locator("#quality")).toContainText(
    "aucune journée n’est complète",
  );
  await page.locator("#customize summary").click();
  await page.locator("#month").selectOption("2");
  await page.locator("#date").selectOption("29");
  await page.locator("#days").selectOption("1");
  await expect(page.locator("#answer")).toContainText("dix");
  await expect(page.locator("#svg")).toBeHidden();
  await page.locator("#broaden").click();
  await expect(page.locator("#answer strong")).toHaveCount(3);
  expect(grids).toHaveLength(1);
  if (browserName === "chromium") await expectAccessible(page);
});

productionTest(
  "a commune search stays local and comparisons count only shared dates",
  async ({ page }) => {
    await page.goto(path);
    await page.locator("#find-other").click();
    await expect(page.locator("#matches button").first()).toBeVisible();
    await page.locator("#locator").scrollIntoViewIfNeeded();
    await expect(page.locator("#locator [data-site]")).toHaveCount(804);
    await expect(page.locator("#finder-status")).not.toContainText(
      "Chargement",
    );
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.locator("#query").fill("97400");
    await page.locator("#places button").first().click();
    await expect(page.locator("#finder-status")).toContainText(
      "France métropolitaine",
    );
    await expect(page.locator("#matches button")).toHaveCount(0);
    await page.locator("#locator select").selectOption("94");
    await expect(page.locator("#locator [data-site]")).toHaveCount(15);
    await page.locator("#query").fill("75014");
    await page.locator("#places button").first().press("Enter");
    const match = page.locator("#matches button").first();
    await expect(match).toContainText("136/140");
    expect(requests).toEqual([]);
    await match.press("Enter");
    const pair = page.locator("#pair");
    await expect(pair.locator("td")).toHaveText([
      "95",
      "108",
      "108",
      "118",
      "129",
      "129",
    ]);
    await expect(pair.locator("caption")).toContainText("136 dates communes");
    await expect(pair.locator(".overlap")).toContainText("123 jours sur 136");
    await expect(pair.locator(".overlap")).toContainText("116 jours");
    await expect(pair.locator(".overlap")).toContainText("16 janvier 2008");
    await expect(pair.locator(".overlap")).toContainText(
      "Aucune heure de départ ne convenait aux deux stations",
    );
    await expect(pair.locator(".overlap")).toContainText("13 h 12–15 h");
    await expect(pair.locator(".overlap")).toContainText("9 h–13 h 06");
    await expect(pair.locator(".exceptions b")).toHaveText([
      "6 jours",
      "6 jours",
      "1 jour",
    ]);
    const dates = pair.locator("#paired-date");
    await expect(dates.locator("option")).toHaveCount(19);
    const exclusive = await dates
      .locator("optgroup")
      .nth(1)
      .locator("option")
      .first()
      .getAttribute("value");
    await dates.selectOption(exclusive!);
    await expect(dates).toBeFocused();
    await expect(pair.locator(".paired-day")).toContainText(
      "Paris–Montsouris · aucun départ au sec",
    );
    await expect(page.locator("#calendar [aria-pressed=true]")).toHaveAttribute(
      "data-date",
      exclusive!,
    );
    await page.locator("#flex").selectOption("0");
    await expect(pair.locator("tbody th")).toHaveText([
      /Heure fixe.*À 10 h/,
      /Avec votre marge.*À 10 h/,
      /Sans contrainte.*De 9 h à 15 h/,
    ]);
    await page.reload();
    await expect(pair).toContainText("Paris–Montsouris");
    const download = page.waitForEvent("download");
    await page.locator("#svg").click();
    const svg = readFileSync(await (await download).path(), "utf8");
    expect(svg).toContain("136 sur 140");
    expect(svg).toContain("123 j sur 136");
    expect(svg).toContain("116 j");
    expect(svg).toContain("Horaires différents nécessaires · 7 j");
    expect(svg).not.toContain("Étude locale");
  },
);

test("a refreshed directory cannot mix editions even when the opening grid is unchanged", async ({
  page,
}) => {
  await page.route("**/directory.json", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), manifestSha256: "0".repeat(64) },
    });
  });
  await page.goto(path);
  await page.locator("#find-other").click();
  await expect(page.locator("#retry-index")).toBeVisible();
  await expect(page.locator("#period")).toContainText(site);
  await page.unroute("**/directory.json");
  await page.locator("#retry-index").click();
  await expect(page.locator("#matches button").first()).toBeVisible();
});

productionTest(
  "shared dates and stations survive a delayed directory",
  async ({ page }) => {
    const gate = Promise.withResolvers<void>();
    await page.route("**/directory.json", async (route) => {
      await gate.promise;
      await route.continue();
    });
    await page.goto(
      path + "?station=75114001&comparer=29120001&date=06-10&duree=240",
    );
    try {
      await page.locator("#customize summary").click();
      await expect(page.locator("#find-station")).toBeHidden();
      await expect(page.locator("#duration")).toBeDisabled();
      await expect(page.locator("#duration")).toHaveValue("240");
      await expect(page.locator("#reset")).toBeEnabled();
    } finally {
      gate.resolve();
    }
    await page.locator("#duration").selectOption("120");
    await expect(page.locator("#pair")).toContainText("Lanvéoc");
    await expect(page.locator("#period")).toContainText("Paris–Montsouris");
    await expect(page.locator("#period")).toContainText("10 juin");
    await expect(page).toHaveURL(/duree=120/);
  },
);

test("a later-only departure at the end of the day explains the unrestricted benchmark", async ({
  page,
}) => {
  await page.goto(path + "?depart=15-00&retard=1");
  await expect(page.locator("#gain")).toContainText("dernier horaire");
  await expect(page.locator("#intro")).not.toContainText("110 jours");
  await expect(page.locator("#margin-key")).toBeHidden();
  await expect(page.locator("#explain")).toContainText(/hors de votre marge/i);
  await expect(page.locator("#answer b")).toHaveText([
    "Heure fixe",
    "Avec votre marge",
    "Sans contrainte",
  ]);
});

productionTest(
  "an already optimal delay-only start stays selected in Nice and in the image",
  async ({ page }) => {
    await page.goto(path + "?station=06088007&depart=10-18&retard=1");
    await expect(page.locator("#explain")).toContainText("10 h 18 · 106 jours");
    await expect(page.locator("#best")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    const download = page.waitForEvent("download");
    await page.locator("#svg").click();
    const svg = readFileSync(await (await download).path(), "utf8");
    expect(svg).toContain("10 h 18 · 106 j");
    expect(svg).not.toContain("9 h 12");
    expect(svg).toContain("ex æquo");
  },
);

test("links detect revised data even within the same reporting period", async ({
  page,
}) => {
  await page.goto(
    path + "?edition=2006-2025&revision=" + "0".repeat(64) + "&depart=10-06",
  );
  await expect(page.locator("#notice")).toContainText("données diffèrent");
  await expect(page.locator("#departure")).toHaveValue("606");
  const digest = await page
    .locator("#weather-root")
    .getAttribute("data-sha256");
  await page.locator("#later-step").click();
  await expect(page).toHaveURL(new RegExp("revision=" + digest));
  await page.reload();
  await expect(page.locator("#departure")).toHaveValue("612");
  await expect(page.locator("#notice")).toBeHidden();
  await page.goBack();
  await expect(page.locator("#notice")).toContainText("données diffèrent");
});

productionTest(
  "a station with a single usable date offers it without silently changing the selection",
  async ({ page }) => {
    await page.goto(path + "?station=07228001");
    await expect(page.locator("#answer")).toContainText("Trop peu");
    const button = page.locator("#broaden");
    await expect(button).toContainText("13 février");
    await button.click();
    await expect(page.locator("#period")).toContainText("16 sur 20");
    await expect(page.locator("#score-title")).toBeFocused();
    await page.goBack();
    await expect(button).toBeVisible();
  },
);

test("an unsupported delay-only parameter cannot silently change the allowed times", async ({
  page,
}) => {
  for (const q of ["retard=true", "retard=1&flex=any"]) {
    await page.goto(path + "?" + q);
    await expect(page.locator("#notice")).toContainText("ajustés");
    await expect(page.locator("#later")).not.toBeChecked();
  }
});

productionTest(
  "a peak at the ceiling leaves its label readable",
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      path + "?station=20004002&date=08-15&duree=60&depart=15-00&retard=1",
    );
    await expect(page.locator("#period")).toContainText(/Ajaccio/i);
    await expect(page.locator(".ceiling span")).toContainText("140 jours");
    const label = await page.locator(".ceiling span").boundingBox();
    const marker = await page.locator(".plot .peak").boundingBox();
    expect(label!.y + label!.height).toBeLessThan(marker!.y);
  },
);

test("every complete day has one outcome and opens its own rainfall", async ({
  page,
}) => {
  await page.goto(path);
  const field = page.locator("#day-field:not([inert])");
  await expect(field.locator("button")).toHaveCount(140);
  await expect(field.locator(".day-grid .shift")).toHaveCount(13);
  await expect(field.locator(".day-grid .beyond")).toHaveCount(
    production ? 23 : 18,
  );
  await expect(field.locator(".day-grid .rain")).toHaveCount(
    production ? 7 : 19,
  );
  const start = field.locator('button[tabindex="0"]');
  await expect(start).toHaveCount(1);
  await start.press("Home");
  await start.press("Enter");
  await expect(page.locator("#detail")).toContainText("10 janvier 2006");
  await expect(page).toHaveURL(/jour=2006-01-10/);
  const early = production ? "2016-01-11" : "2008-01-15";
  await field.locator('[data-date="' + early + '"]').click();
  await expect(page.locator("#detail")).toContainText("Au sec");
  await expect(page.locator("#calendar [aria-pressed=true]")).toHaveAttribute(
    "data-date",
    early,
  );
  await page.locator("#flex").selectOption("0");
  await expect(field.locator(".day-grid .shift")).toHaveCount(0);
});

test("the day grid follows visible rows and columns without wrapping at the edges", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const field = page.locator("#day-field:not([inert])");
  const current = field.locator('button[tabindex="0"]');
  for (const days of [1, 7]) {
    await page.goto(path + "?jours=" + days);
    await current.press("Home");
    await page.keyboard.press("ArrowLeft");
    await expect(current).toHaveAttribute("data-date", "2006-01-10");
    for (let i = 0; i < days; i++) await page.keyboard.press("ArrowDown");
    await expect(current).toHaveAttribute("data-date", "2016-01-10");
    await page.keyboard.press("ArrowRight");
    await expect(current).toHaveAttribute("data-date", "2017-01-10");
    await current.press("End");
    await page.keyboard.press("ArrowDown");
    await expect(current).toHaveAttribute(
      "data-date",
      days === 1 ? "2025-01-10" : "2025-01-16",
    );
    await expect(current).toBeFocused();
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await current.press("Home");
  await page.keyboard.press("ArrowDown");
  await expect(current).toHaveAttribute("data-date", "2007-01-10");
  await page.keyboard.press("ArrowRight");
  await expect(current).toHaveAttribute("data-date", "2007-01-11");
});

test("the sources footer keeps the selected stations and quality figures", async ({
  page,
}) => {
  const stations = production
    ? "station=75114001&comparer=17300009"
    : "station=29163003&comparer=29120001";
  await page.goto(path + "?" + stations + "&date=07-15&depart=12-00");
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  const url = page.url();
  const quality = page.locator("#quality");
  const original = await quality.textContent();
  expect(original).toBeTruthy();
  await page.locator("footer a").first().click();
  await expect(page).toHaveURL(url + "#sources");
  await expect(quality).toHaveText(original!);
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(quality).toHaveText(original!);
});

test("a committed departure survives immediate reload", async ({ page }) => {
  await page.goto(path);
  const slider = page.locator("#departure");
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await slider.press("ArrowRight");
  expect(page.url()).toContain("depart=10-06");
  await page.reload();
  await expect(slider).toHaveValue("606");
});

productionTest(
  "the six-minute comparison opens on the shared date",
  async ({ page }) => {
    await page.goto(path);
    await page.getByRole("link", { name: /à six minutes près/ }).click();
    await expect(page.locator("#pair")).toContainText(/13 h 06|13:06/);
    await expect(page.locator("#pair")).toContainText(/13 h 12|13:12/);
  },
);
