import { expect, type Page } from "@playwright/test";
import { test, projects } from "./site";
import { expectAccessible } from "./accessibility";
import { downloadBytes, viewPixels } from "./download";

const project = projects.find((p) => p.id === "bytes")!;
const [network, race, scan, film] = project.experiments.map(
  (path) => project.slug + path,
);

async function checkExport(page: Page, answer: string) {
  const svg = await downloadBytes(page, "#view-svg");
  const { url, words } = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, "image/svg+xml");
    return {
      url: doc.querySelector("desc")!.textContent,
      words: doc.documentElement.textContent,
    };
  }, svg.toString());
  expect(words).toContain(answer);
  expect(words).not.toMatch(/NaN|undefined|Infinity/);
  const share = new URL(url!);
  expect(share.searchParams.get("edition")).toBe("2026-10");
  expect(share.searchParams.get("sha256")).toMatch(/^[a-f0-9]{64}$/);
  if (test.info().project.name === "chromium") {
    const pixels = await viewPixels(page);
    expect(
      await pixels.evaluate(
        ({ data, width, height }) =>
          width === 1200 &&
          height > 400 &&
          data.some((v, i) => i % 4 === 0 && v > 150),
      ),
    ).toBe(true);
  }
  return share;
}

test("a request changes the lead, history and the exported time together", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(network);
  const add = page.locator("[data-add]");
  // The fixture build adds a demo banner above the publication.
  await page.evaluate(() =>
    window.scrollBy(0, document.querySelector(".watermark")?.clientHeight ?? 0),
  );
  await expect(add).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".winner")).toContainText(
    "B finishes 20 ms earlier",
  );
  const y = (await add.boundingBox())!.y;
  await add.press("Enter");
  await expect(add).toBeFocused();
  await expect(page.locator(".winner")).toBeInViewport({ ratio: 1 });
  expect((await add.boundingBox())!.y).toBeCloseTo(y, 0);
  await expect(page.locator(".winner")).toContainText(
    "A finishes 50 ms earlier",
  );
  const share = await checkExport(page, "960 ms");
  expect(share.searchParams.get("requests")).toBe("11");
  await page.goBack();
  await expect(page.locator("#requests")).toHaveValue("10");
  await page.goForward();
  await page.locator("#together").click();
  await expect(page.locator(".winner")).toContainText("650 ms");
  await page.goto(share.href);
  await expect(page.locator("#requests")).toHaveValue("11");
  await page.locator(".network summary").click();
  await page.getByLabel("B · round trip (ms)").fill("82");
  await page.keyboard.press("Tab");
  await page.locator('[data-count="10"]').click();
  await expect(page.locator(".winner")).toHaveText("Both finish together.");
  await expect(page.locator(".timelines svg")).toHaveAccessibleName(
    /900 ms total/,
  );
});
test("switching network views keeps the document and both selections", async ({
  page,
}) => {
  await page.goto(network);
  await page.locator("[data-add]").click();
  const documents: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "document") documents.push(request.url());
  });
  await page.locator("#observations").press("Enter");
  const pin = page.getByLabel("Pin a place");
  await pin.fill("IQ");
  await pin.press("Enter");
  await page.locator("#model").click();
  await expect(page.locator("#requests")).toHaveValue("11");
  await page.goBack();
  await expect(pin).toHaveValue("Iraq");
  await page.goForward();
  await page.locator("[data-measured]").click();
  await expect(pin).toHaveValue("Iraq");
  await expect(page.locator("#observations")).toBeInViewport();
  expect(documents).toEqual([]);
});
test("monthly readings keep the selected pair, including a coverage loss", async ({
  page,
}) => {
  await page.goto(network + "?view=observations");
  const pin = page.getByLabel("Pin a place");
  await pin.fill("IQ");
  await pin.press("Tab");
  await expect(pin).toHaveValue("Iraq");
  await expect(page.locator('[data-group="0"]')).toContainText(/Trade-off\s*0/);
  await page
    .getByRole("combobox", { name: "Month", exact: true })
    .selectOption("2026-09");
  const link = await checkExport(page, "Iraq");
  expect(link.searchParams.get("month")).toBe("2026-09");
  await page.getByText("Test minimum and coverage", { exact: true }).click();
  await page.locator('.floors [data-floor="50000"]').click();
  await expect(page.locator(".warning")).toContainText("short of 50,000");
  await expect(page.locator(".warning button")).toBeInViewport();
  await page.reload();
  await expect(page.locator(".result")).toContainText("unavailable");
  await page.locator(".warning button").click();
  await expect(pin).toHaveValue("Iraq");
  await expect(page.locator(".result")).toContainText("Sep 2026");
  await page.locator("#restart").click();
  await expect(pin).toHaveValue("France");
  await page.goBack();
  await expect(pin).toHaveValue("Iraq");
});
test("a link limit reverses the race while scrubbing preserves final times", async ({
  page,
}) => {
  await page.goto(race);
  await page.locator("#race-end").click();
  await expect(page.locator(".race-count")).toHaveText([
    /Finished/,
    /Finished/,
  ]);
  await page.locator('[data-link="2500"]').click();
  await expect(page.locator(".race-answer")).toContainText(
    "Disk wins by 33.36 s",
  );
  await page.locator("#race-clock").press("Home");
  await expect(page.locator("#race-now")).toHaveText("0 s");
  const link = await checkExport(page, "33.36 s");
  expect(link.searchParams.get("clock")).toBe("0");
  await page.reload();
  await expect(page.locator("#race-clock")).toHaveValue("0");
  const file = page.locator("#race-file");
  await file.fill("1500000");
  await file.press("Tab");
  await expect(file).toHaveValue("100000");
  await page.locator('[data-link="10000"]').click();
  await page.locator("#race-target").click();
  await expect(file).toHaveValue("67760");
  await expect(page.locator("#race-result")).toBeFocused();
  await expect(page.locator(".race-answer")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".race-plot")).toBeInViewport();
  await expect(page.locator(".race-answer")).toContainText(/tie|together/i);
});
test("phone shortcuts keep the verdict nearby and link back to its evidence", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(project.slug);
  await page.getByRole("link", { name: /Compare network tests/ }).click();
  await page.locator('[data-peer="JP"]').click();
  const verdict = page.locator(".local-result");
  await expect(verdict).toBeInViewport();
  await expect(verdict).toContainText("Japan");
  await verdict.click();
  await expect(page.locator(".metrics")).toBeInViewport();
  await page.goto(race);
  await page.locator("#race-above").click();
  await expect(verdict).toBeInViewport();
  await expect(verdict).toContainText("0.749 ms");
  await expect(page.locator("#race-target")).toBeHidden();
  await verdict.click();
  await expect(page.locator(".race-answer")).toBeInViewport();
});
test("a tape comparison carries both cartridges into the full read", async ({
  page,
}) => {
  await page.goto(film);
  await page.getByRole("button", { name: "More tracks" }).click();
  await expect(page.locator(".film-explain")).toContainText(
    "8 h 20 min longer",
  );
  await page.getByText("Compare the specifications").click();
  await expect(page.locator(".film details")).toContainText(
    "Each tape occupies about 68 cm³.",
  );
  await checkExport(page, "LTO-9");
  await page.getByRole("link", { name: /Compare full reads/ }).click();
  await expect(page.locator(".scan-selected")).toHaveCount(2);
  await expect(page.locator(".scan-answer")).toContainText("75,000");
  await page.getByLabel("Device family").selectOption("ibm");
  const link = await checkExport(page, "6,250");
  expect(link.searchParams.get("family")).toBe("ibm");
  await page.goBack();
  await expect(page.locator(".scan-selected")).toHaveCount(2);
});
test("unsupported and incompatible shared settings disclose the fallback", async ({
  page,
}) => {
  for (const query of [
    "edition=old",
    "sha256=bad",
    "requests=0",
    "requests=2&requests=3",
    "view=model&pin=IQ",
    "view=observations&requests=2",
  ]) {
    await page.goto(network + "?" + query);
    await expect(page.locator("#invalid-link")).toBeVisible();
  }
});
test("each opening is accessible and fits the viewport", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "One axe audit per view");
  for (const path of [
    project.slug,
    network,
    network + "?view=observations",
    race,
    scan,
    film,
  ]) {
    await page.goto(path);
    if (path !== project.slug)
      await expect(page.locator("#view-tools")).toBeVisible();
    await expectAccessible(page);
    await page.setViewportSize({ width: 320, height: 680 });
    expect(
      await page.evaluate(() => document.body.scrollWidth),
      path,
    ).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 1440, height: 900 });
  }
});
test.describe("static answers", () => {
  test.use({ javaScriptEnabled: false });
  test("the openings remain readable before enhancement", async ({ page }) => {
    for (const [path, value] of [
      [network, "20 ms earlier"],
      [network + "?view=observations", "102.45"],
      [race, "36.64 s"],
      [scan, "288 GB"],
      [film, "302 m"],
    ]) {
      await page.goto(path);
      const answer = page.locator(
        path.includes("observations") ? "#measurements" : "#experiment",
      );
      await expect(answer).toBeVisible();
      await expect(answer).toContainText(value);
      await expect(page.locator("#view-static")).toBeVisible();
    }
  });
});
