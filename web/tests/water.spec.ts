import { expect, type Page } from "@playwright/test";
import { expectAccessible } from "./accessibility";
import { svgContents, downloadBytes, viewPixels } from "./download";
import { projects, test } from "./site";

const route = projects.find(({ id }) => id === "water")!.slug;
const canals = "?bassin=Corse&usage=canaux&mois=7&vue=almanach";
const undefinedShare = "Part indéfinie, total annuel nul";
const missing = "Usage non renseigné";

async function monthly(page: Page) {
  await page.locator("#numbers > summary").click();
  const rows = page.locator("#monthly tbody tr");
  await expect(rows).toHaveCount(12);
  await expect(rows.first()).toBeVisible();
  return rows;
}

test.describe("static opening", () => {
  test.use({ javaScriptEnabled: false });

  test("the July balance and annual shares are readable before enhancement", async ({
    page,
  }) => {
    await page.goto(route + canals);
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.locator("#answer .reading")).toContainText(
      "environ 46 litres",
    );
    const july = (await monthly(page)).nth(6);
    for (const value of ["juillet", "3 221,30", "1 467,84", "10,46", "29,24"])
      await expect(july).toContainText(value, { ignoreCase: true });
  });
});

test("a change of use preserves July and reset restores the national balance", async ({
  page,
}) => {
  await page.goto(route);
  const answer = page.locator("#answer .reading");
  await expect(answer).toContainText("environ 46 litres");
  const irrigation = page.locator("#uses button[data-use=irrigation]");
  if (test.info().project.use.hasTouch) await irrigation.tap();
  else await irrigation.press("Enter");
  await expect(page.locator("#use")).toHaveValue("irrigation");
  await expect(answer).toContainText("environ 87 litres");
  await expect(page.locator("#summary")).toContainText("86,89");
  await page.locator("#use").selectOption("energie");
  await expect(answer).toContainText("environ 4 litres");
  await page.locator("#basin").selectOption("Corse");
  await expect(
    page.locator("#answer > p").filter({ hasText: missing }),
  ).toBeVisible();
  await expect(page.locator("#answer .fork")).toHaveCount(0);
  await page.locator("#reset").click();
  await expect(page.locator("#basin")).toHaveValue("");
  await expect(page.locator("#use")).toHaveValue("");
  await expect(page.locator("#month")).toHaveValue("7");
  await expect(answer).toContainText("environ 46 litres");
  await expectAccessible(page);
});

test("August's exception opens Charente and history restores the national calendar", async ({
  page,
}) => {
  await page.goto(route);
  await page.locator("#almanach").press("Enter");
  const answer = page.locator("#answer");
  await expect(answer).toContainText("10,46");
  await expect(answer).toContainText("29,24");
  const months = page.locator("#calendar button[data-month]");
  await expect(months).toHaveCount(12);
  const august = months.nth(7);
  await expect(august).toHaveAccessibleName(/août.*39.*40/i);
  await august.press("Enter");
  await expect(august).toBeFocused();
  await expect(august).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#month")).toHaveValue("8");
  const exception = page.locator("#exceptions button[data-basin]");
  await expect(exception).toHaveCount(1);
  await expect(exception).toHaveAttribute("data-basin", "Charente");
  await exception.press("Enter");
  await expect(answer).toBeFocused();
  await expect(page.locator("#basin")).toHaveValue("Charente");
  await page.goBack();
  await expect(page.locator("#basin")).toHaveValue("");
  await expect(august).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await page.reload();
  await expect(page.locator("#basin")).toHaveValue("Charente");
  await expect(page.locator("#month")).toHaveValue("8");
  await expect(page.locator("#almanach")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#use").selectOption("irrigation");
  await expect(months.nth(6)).toHaveAccessibleName(/juillet.*Indéterminé.*40/);
  await expect(months.nth(6).locator("b")).toHaveText("—");
  await expect(months.first().locator("b + span")).toHaveText("(8)");
});

test("a zero annual denominator preserves the other share and its monthly volumes", async ({
  page,
}) => {
  await page.goto(route + canals);
  await expect(page.locator("#summary")).toContainText("2,91");
  const july = (await monthly(page)).nth(6);
  for (const value of ["0,10", "0,00", "2,91", undefinedShare])
    await expect(july).toContainText(value);
  const month = page.locator('#calendar button[data-month="7"]');
  await expect(month).toHaveAccessibleName(/juillet.*23/i);
  await page.locator("#partage").click();
  await expect(page.locator("#answer .reading")).toContainText(
    "consommation estimée est nulle",
  );
  await page.locator("#basin").selectOption("Seine aval");
  await expect(page.locator("#answer .reading")).toContainText(
    "Prélèvement nul",
  );
  await expect(page.locator("#answer .fork svg")).toHaveCount(0);
  await expect(july).toContainText("0,00");
  await expect(july).not.toContainText("2,91");
  await expect(july.getByRole("cell", { name: undefinedShare })).toHaveCount(2);
  await page.locator("#almanach").click();
  await page.locator("#use").selectOption("energie");
  await expect(month).toHaveAccessibleName(/juillet.*16/i);
  await page.locator("#bassins").click();
  await page.setViewportSize({ width: 390, height: 844 });
  const seasons = page.locator("#seasons");
  await seasons.locator("summary").click();
  await expect(
    seasons
      .getByRole("rowheader", { name: "Corse", exact: true })
      .locator(".."),
  ).toContainText(missing);
  await page.locator("#use").selectOption("canaux");
  await expect(
    seasons
      .getByRole("rowheader", { name: "Corse Consommation" })
      .locator(".."),
  ).toContainText(undefinedShare);
  await expect(
    seasons
      .getByRole("rowheader", { name: "Corse Prélèvements" })
      .locator("..")
      .locator("td"),
  ).toHaveCount(12);
  await seasons
    .getByRole("columnheader", { name: "décembre" })
    .scrollIntoViewIfNeeded();
  await expect(
    seasons
      .getByRole("row", { name: /Seine aval Consommation/ })
      .locator("td span"),
  ).toBeInViewport({ ratio: 1 });
  await page.locator("#use").selectOption("energie");
  await expectAccessible(page);
  await seasons.locator("summary").click();
  const profiles = page.locator("#profiles button[data-basin]");
  await expect(profiles).toHaveCount(40);
  await page.locator("#profiles button[data-basin=Corse]").press("Enter");
  await expect(page.locator("#answer")).toBeFocused();
  await expect(page.locator("#answer")).toContainText(missing);
  await expect(page.locator("#summary")).toContainText(missing);
  await expect(july).toContainText(missing);
  await expect(july).not.toContainText(/0,00|indéfinie/);
  await expectAccessible(page);
});

test("shared links retain valid fields, the edition and the selected view", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      share: { value: undefined },
      clipboard: { value: undefined },
    });
  });
  await page.goto(
    route + "?bassin=Corse&mois=13&usage=inconnu&vue=inconnue&edition=2050",
  );
  await expect(page.locator("#notice")).toBeVisible();
  await expect(page.locator("#basin")).toHaveValue("Corse");
  await expect(page.locator("#month")).toHaveValue("7");
  await expect(page.locator("#use")).toHaveValue("");
  await expect(page.locator("#partage")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("#month").selectOption("8");
  await page.locator("#use").selectOption("canaux");
  await page.locator("#bassins").click();
  await page.locator("#share").click();
  await expect(page.locator("#link")).toBeVisible();
  const url = new URL(await page.locator("#link").inputValue());
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    bassin: "Corse",
    usage: "canaux",
    mois: "8",
    vue: "bassins",
    edition: "2020",
    sha256: await page.locator("#snapshot").getAttribute("data-sha256"),
  });
  await page.goto(url.href);
  await expect(page.locator("#notice")).toBeHidden();
  await expect(page.locator("#bassins")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#basin")).toHaveValue("Corse");
  await expect(page.locator("#month")).toHaveValue("8");
  await expect(page.locator("#use")).toHaveValue("canaux");
  await page.setViewportSize({ width: 320, height: 780 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await expect(
    page.locator("#profiles button[data-basin=Corse]"),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expectAccessible(page);
});

test("standalone exports distinguish undefined shares, zero withdrawals and absent records", async ({
  page,
}) => {
  await page.goto(route + canals);
  const digest = await page.locator("#snapshot").getAttribute("data-sha256");
  const svg = () => svgContents(page, "#svg");
  const calendar = await svg();
  const link = new URL(calendar.description!);
  expect(Object.fromEntries(link.searchParams)).toMatchObject({
    bassin: "Corse",
    usage: "canaux",
    vue: "almanach",
    edition: "2020",
    sha256: digest,
  });
  for (const label of [
    "Corse",
    "France Stratégie",
    "2020",
    "2,91",
    undefinedShare,
  ])
    expect(calendar.text).toContain(label);
  await page.locator("#partage").click();
  await expect(page.locator("#download")).toBeHidden();
  await page.locator("#basin").selectOption("Seine aval");
  expect((await svg()).text).toContain("Prélèvement nul");
  await page.locator("#basin").selectOption("Corse");
  await page.locator("#use").selectOption("energie");
  await page.locator("#bassins").click();
  const profiles = await svg();
  expect(profiles.text).toContain(missing);
  expect(profiles.text).toContain("Charente");
  const png = await downloadBytes(page, "#png");
  expect(png.toString("ascii", 1, 4)).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBeGreaterThan(1200);
});

test("the opening PNG draws both outlets at their relative thicknesses", async ({
  page,
}) => {
  await page.goto(route);
  const image = await viewPixels(page, "");
  const [dark, light] = await image.evaluate(({ data, width }) => {
    // Sample the straight section of the outlets before their labels.
    let dark = 0,
      light = 0;
    for (let y = 210; y < 480; y++) {
      const i = 4 * (width * y + 800);
      if (data[i] < 110 && data[i + 2] > 130) dark++;
      if (data[i] >= 120 && data[i] < 180 && data[i + 1] > 180) light++;
    }
    return [dark, light];
  });
  expect(dark).toBeGreaterThan(30);
  expect(light).toBeGreaterThan(dark);
});

test("the seasonal shortcut reveals the August exception even from another basin", async ({
  page,
}) => {
  await page.goto(route + "?bassin=Sambre");
  await page.locator(".next button").click();
  await page.locator('.tally button[data-month="8"]').click();
  await expect(page.locator("#basin")).toHaveValue("Charente");
  await expect(page.locator("#month")).toHaveValue("8");
  const totals = page.locator(".totals");
  for (const value of ["6,83", "7,71", "0,88 point", "39 autres"])
    await expect(totals).toContainText(value);
  await totals.locator("button").click();
  await expect(page.locator("#basin")).toHaveValue("");
  await expect(page.locator("#month")).toHaveValue("8");
});

test("the mobile atlas keeps the selection and line key beside distant profiles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route + "?vue=bassins&usage=irrigation&mois=8");
  const profile = page.locator('#profiles [data-basin="Lot"]');
  await profile.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const key = page.locator(".atlas-key");
  // IntersectionObserver can round a sticky edge by a fraction of a pixel.
  await expect(key).toBeVisible();
  expect(
    await key.evaluate((el) => {
      const { top, bottom, left, right } = el.getBoundingClientRect();
      return (
        top >= 0 && bottom <= innerHeight && left >= 0 && right <= innerWidth
      );
    }),
  ).toBe(true);
  for (const label of [
    "août 2020",
    "Irrigation",
    "Consommation",
    "Prélèvements",
  ])
    await expect(key).toContainText(label, { ignoreCase: true });
  await profile.focus();
  await profile.press("Enter");
  await expect(page.locator("#basin")).toHaveValue("Lot");
  await expect(page.locator("#month")).toHaveValue("8");
  await expect(page.locator("#use")).toHaveValue("irrigation");
});
