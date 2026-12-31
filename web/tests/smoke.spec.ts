import { createHash } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, type Page, type Response } from "@playwright/test";
import {
  beginVisit,
  openPortFilters,
  waitForPrices,
  test,
  projects,
  prices,
} from "./site";
import type { Data } from "../src/projects/prices/schema";

const live = process.env.LIVE === "1";
const weather = projects.find((project) => project.id === "weather")!;

async function openRevision(page: Page, path: string, revision: string) {
  // A test may visit several pages while the CDN is updating.
  const timeout = live ? 90000 : 10000;
  if (live) test.setTimeout(test.info().timeout + timeout);
  let attempts = 0;
  let staleFailures = 0;
  let observed = "unavailable";
  try {
    await expect
      .poll(
        async () => {
          attempts++;
          const visit = beginVisit(page);
          await page.goto(path, { timeout: 15000 });
          const marker = await page.evaluate(
            () =>
              document.querySelector<HTMLMetaElement>(
                'meta[name="build-revision"]',
              )?.content,
          );
          observed =
            marker && /^(?:[a-f0-9]{40}|local)$/.test(marker)
              ? marker
              : "invalid or absent";
          if (observed !== revision)
            staleFailures += visit.discardStaleFailures();
          return observed;
        },
        {
          message: "Expected HTML revision for " + path,
          timeout,
          intervals: live ? [15000] : [100],
        },
      )
      .toBe(revision);
  } finally {
    if (live && process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `HTML ${path} after ${attempts} attempt(s) — observed ${observed}, expected ${revision}, stale-page errors ${staleFailures}\n`,
      );
  }
}

test("a stale HTML revision triggers another visit to the same URL", async ({
  page,
}) => {
  test.skip(live, "Only the local server supplies synthetic HTML");
  const url = new URL("./", test.info().project.use.baseURL).href;
  let visits = 0;
  const revision = "a".repeat(40);
  await page.route(url + "retired.js", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<meta name="build-revision" content="${++visits === 1 ? "b".repeat(40) : revision}">${visits === 1 ? '<script src="retired.js"></script>' : ""}`,
    }),
  );
  await openRevision(page, "./", revision);
  expect(visits).toBe(2);
});

function expectedRevision() {
  const revision: string = live
    ? (process.env.GITHUB_SHA ?? "")
    : JSON.parse(readFileSync(".prepared/build.json", "utf8")).revision;
  expect(revision).toMatch(
    live ? /^[a-f0-9]{40}$/ : /^(?:[a-f0-9]{40}|local)$/,
  );
  return revision;
}

function supplement() {
  return readFileSync(
    live
      ? "../data/waiting/sensitivity.json"
      : ".prepared/waiting.supplement.json",
    "utf8",
  );
}

function payload(id: string) {
  let file = `.prepared/${id}.json`;
  if (live) {
    file = `../data/${id}/${id}.json`;
    if (id === weather.id) {
      const { manifest, sha256 } = JSON.parse(
        readFileSync("../data/snapshots.json", "utf8"),
      ).active.weather;
      expect(sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(manifest).toBe(`data/weather/snapshot/${sha256}.json`);
      file = "../" + manifest;
    }
  }
  const bytes = readFileSync(file);
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}

test("the build index and downloads match all active editions", async ({
  request,
}) => {
  if (live) test.setTimeout(240000);
  const prepared = live
    ? undefined
    : JSON.parse(readFileSync(".prepared/build.json", "utf8"));
  const editions = live
    ? JSON.parse(readFileSync("../data/snapshots.json", "utf8")).active
    : prepared.datasets;
  expect(Object.keys(editions).sort()).toEqual(
    projects.map(({ id }) => id).sort(),
  );
  const datasets: Record<
    string,
    { edition: string; sha256: string; supplementSha256?: string }
  > = {};
  for (const { id } of projects) {
    const { bytes, sha256 } = payload(id);
    if (id === weather.id) expect(sha256).toBe(editions[id].sha256);
    datasets[id] = { edition: editions[id].edition, sha256 };
    const path = `${id}-${sha256}.json`;
    const response = await request.get(path);
    expect(response.ok(), path).toBe(true);
    expect((await response.body()).equals(bytes), path).toBe(true);
  }
  datasets.waiting.supplementSha256 = createHash("sha256")
    .update(supplement())
    .digest("hex");
  const alternative = await request.get(
    `waiting-${datasets.waiting.supplementSha256}.json`,
  );
  expect(alternative.ok()).toBe(true);
  expect((await alternative.body()).equals(Buffer.from(supplement()))).toBe(
    true,
  );
  const index = await request.get(
    live ? `build.json?check=${Date.now()}` : "build.json",
  );
  expect(index.ok(), "build.json").toBe(true);
  expect(await index.json()).toEqual({
    revision: expectedRevision(),
    profile: live ? "production" : prepared.profile,
    datasets,
  });
});

test("the published water balance sums local volumes before division", async ({
  page,
}) => {
  const project = projects.find(({ id }) => id === "water")!;
  const { bytes, sha256 } = payload(project.id);
  const { basins }: import("../src/projects/water/model").Data = JSON.parse(
    bytes.toString(),
  );
  await openRevision(page, project.slug, expectedRevision());
  await expect(page.locator("#snapshot")).toHaveAttribute(
    "data-sha256",
    sha256,
  );
  for (const month of [7, 1]) {
    if (month !== 7) await page.locator("#month").selectOption(String(month));
    let withdrawn = 0;
    let consumed = 0;
    for (const series of Object.values(basins).flat()) {
      if (!series) continue;
      const [input, use] = series[month - 1]!;
      withdrawn += input;
      consumed += use;
    }
    await expect(page.locator('#uses button[data-use=""] b')).toContainText(
      ((100 * consumed) / withdrawn).toFixed(2).replace(".", ","),
    );
  }
});

test("the published Estonia trace agrees with the full FIGARO edition", async ({
  page,
}) => {
  const project = projects.find(({ id }) => id === "figaro")!;
  const { bytes, sha256 } = payload(project.id);
  const data: import("../src/projects/figaro/model").Data = JSON.parse(
    bytes.toString(),
  );
  const { va } = data.accounts["2024"].C26.EE;
  await openRevision(
    page,
    project.slug +
      "?year=2024&industry=C26&view=connections&producer=EE&origin=CN",
    expectedRevision(),
  );
  await expect(page.locator("#snapshot")).toHaveAttribute(
    "data-sha256",
    sha256,
  );
  await expect(page.locator("#focus")).toContainText(
    "China → Estonia · €" + va.CN.toFixed(2),
  );
  await page.locator("#origin").selectOption("");
  const leaders = page.locator("#leaders");
  await expect(leaders).toContainText("€" + va.FI.toFixed(2));
  await page.locator("#fold").click();
  await expect(page.locator("#producer")).toHaveValue("EE");
  await expect(page.locator("#direct")).toHaveText(
    "€" + data.accounts["2024"].C26.EE.direct.toFixed(2),
  );
});

test("the published Spanish port shares follow the selected weighting", async ({
  page,
}) => {
  const project = projects.find(({ id }) => id === "ports")!;
  const { bytes, sha256 } = payload(project.id);
  const data: import("../src/projects/ports/model").Data = JSON.parse(
    bytes.toString(),
  );
  // Reconstruct both denominators directly from the quarterly observations.
  const sample = data.ports
    .filter(({ code }) => code.startsWith("ES_"))
    .flatMap(({ years }) => {
      const quarters = years[2025];
      if (!quarters) return [];
      const annual = [0, 1, 2, 3].map((i) =>
        quarters.reduce((total, quarter) => total + quarter[i]!, 0),
      );
      return annual[0] + annual[2] >= 100_000 ? [annual] : [];
    });
  expect(sample.length).toBeGreaterThan(1);
  await openRevision(
    page,
    project.slug + "?year=2025&country=ES",
    expectedRevision(),
  );
  await expect(page.locator("#snapshot")).toHaveAttribute(
    "data-sha256",
    sha256,
  );
  await openPortFilters(page);
  await expect(page.locator("#country")).toHaveValue("ES");
  await expect(page.locator("#sample")).toContainText(String(sample.length));
  for (const weight of ["equal", "pooled"]) {
    if (weight === "pooled") await page.locator("#pooled").click();
    for (const [i, direction] of [
      [0, "arriving"],
      [2, "departing"],
    ] as const) {
      const rate =
        weight === "pooled"
          ? sample.reduce((n, row) => n + row[i + 1], 0) /
            sample.reduce((n, row) => n + row[i], 0)
          : sample.reduce((n, row) => n + row[i + 1] / row[i], 0) /
            sample.length;
      await expect(page.locator("#summary .current")).toContainText(
        (100 * rate).toFixed(2) + "% " + direction,
      );
    }
  }
});

const materials = projects.find((project) => project.id === "materials")!;
test("the published ore rankings and selected uses match the Eurostat edition", async ({
  page,
}) => {
  const { bytes, sha256 } = payload(materials.id);
  const data: import("../src/projects/materials/model").Data = JSON.parse(
    bytes.toString(),
  );
  const year = data.latestCommonYear;
  await openRevision(
    page,
    materials.slug +
      "?view=products&metal=all&year=" +
      year +
      "&edition=" +
      data.edition +
      "&sha256=" +
      sha256,
    expectedRevision(),
  );
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(page.locator("#snapshot")).toHaveAttribute(
    "data-sha256",
    sha256,
  );
  await expect(page.locator("#notice")).toBeHidden();
  if (live) await expect(page.locator("#stale")).toBeHidden();
  for (const [metal, code] of [
    ["all", "MF2"],
    ["copper", "MF221"],
    ["iron", "MF21"],
    ["tin", "MF225"],
  ] as const) {
    await page.locator("#metal").selectOption(metal);
    const row = data.products[year][code];
    const ranked = Object.entries(row)
      .filter(([key]) => key !== "TOTAL")
      .sort(([, a], [, b]) => b.t! - a.t!);
    const cells = page.locator("#product-table tbody tr");
    await expect(cells).toHaveCount(64);
    const [leader, value] = ranked[0]!;
    await expect(cells.first()).toHaveAttribute("data-row", leader);
    await expect(cells.first().locator("td").nth(1)).toContainText(
      value.t!.toLocaleString("en-GB"),
    );
    await expect(page.locator(".use").first()).toHaveAttribute(
      "data-use",
      leader,
    );
    await expect(page.locator("#lead")).toContainText(
      ((value.t! / row.TOTAL.t!) * 100).toFixed(1) + "%",
    );
    await expect(page.locator("#history p")).toContainText(
      row.CPA_F.t!.toLocaleString("en-GB"),
    );
  }
  await page.locator("[data-view=countries]").click();
  await expect(page.locator("#country-chart tbody tr")).toHaveCount(27);
  const france = data.countries[year].FR;
  await expect(page.locator("#country-summary dd")).toContainText(
    [france.DE.t!, france.RMC.t!].map((value) => value.toLocaleString("en-GB")),
  );
});

async function checkBytesChapter(page: Page, suffix: string) {
  const { bytes, sha256 } = payload("bytes");
  await expect(page.locator("#snapshot")).toHaveAttribute(
    "data-sha256",
    sha256,
  );
  if (suffix === "same-bytes/") {
    await expect(page.locator("#requests")).toHaveValue("10");
    await expect(page.locator(".winner")).toContainText(
      "B finishes 20 ms earlier",
    );
    await page.locator("[data-add]").click();
    await expect(page.locator("#requests")).toHaveValue("11");
    await expect(page.locator(".winner")).toContainText(
      "A finishes 50 ms earlier",
    );
    await page.locator("#observations").click();
    const { places }: import("../src/projects/bytes/types").Data = JSON.parse(
      bytes.toString(),
    );
    await expect(
      page.locator(".observed .metrics tbody tr").first().locator("td"),
    ).toHaveText(
      ["FR", "GB"].map((code) => (places[code].at(-1)![1] / 1e6).toFixed(2)),
    );
  } else if (suffix === "the-race/") {
    await page.locator('[data-link="1000"]').click();
    await expect(page.locator("#race-cross")).toContainText("No crossing");
  } else if (suffix === "reading-everything/") {
    await page.locator('.scan-tools [data-mode="job"]').click();
    await expect(page.getByText("Too small", { exact: true })).toHaveCount(2);
  } else if (suffix === "making-room/") {
    await page.getByRole("button", { name: "More tracks" }).click();
    await expect(page.locator(".film-answer")).toContainText("12 TB more");
  }
}

for (const { id, slug, experiments } of projects) {
  for (const suffix of ["", ...experiments]) {
    const path = slug + suffix;
    // The price and weather checks already open their canonical URLs.
    if (path === prices.slug || path === weather.slug) continue;
    test("published HTML revision for " + path, async ({ page }) => {
      await openRevision(page, path, expectedRevision());
      if (id === "bytes" && suffix) await checkBytesChapter(page, suffix);
    });
  }
}

test("the published price file, answer and selected format agree", async ({
  page,
}) => {
  const revision = expectedRevision();
  const { bytes: expected, sha256: digest } = payload(prices.id);
  const data: Data = JSON.parse(expected.toString());
  if (live) {
    for (const market of ["2502", "2503"]) {
      const series = data.series.filter((s) => s.market === market);
      const latest = data.weeks.findLastIndex((_, i) =>
        series.some((s) => s.values[i]!.some((quote) => quote !== null)),
      );
      expect(latest, "No quotes for RNM M" + market).toBeGreaterThanOrEqual(0);
      expect
        .soft(
          Date.now() - Date.parse(data.weeks[latest]!),
          "RNM M" + market + " has no quote in the last 21 days",
        )
        .toBeLessThan(21 * 86400000);
    }
  }
  const [loose, net] = ["courgette-vrac", "courgette-filet"].map(
    (key) => data.series.find((s) => s.key === key)!.values,
  );
  const june = data.weeks.flatMap((date, i) =>
    date.slice(5, 7) === "06" &&
    !loose![i]!.includes(null) &&
    !net![i]!.includes(null)
      ? [i]
      : [],
  );
  expect(june.length).toBeGreaterThan(0);
  await openRevision(page, "./", revision);
  await page.evaluate(() => document.fonts.ready);
  const story = page.locator(
    `article:has(a[href="${new URL(prices.slug, page.url()).pathname}"])`,
  );
  await expect(story).toBeVisible();
  const counts = [loose!, net!].map(
    (values) => june.filter((i) => values[i]![0]! <= values[i]![1]!).length,
  );
  await expect(story).toContainText(
    data.weeks[0]!.slice(0, 4) + "–" + data.weeks.at(-1)!.slice(0, 4),
  );
  await expect(story.locator(".sources")).toHaveAttribute(
    "href",
    new URL(prices.slug, page.url()).pathname + "#sources",
  );
  await openRevision(page, prices.slug, revision);
  await waitForPrices(page);
  await expect(page.locator(".crop")).toHaveCount(data.series.length);
  await openRevision(page, prices.slug + "?produit=courgette&mois=6", revision);
  await waitForPrices(page);
  await expect(page.locator("#snapshot")).toHaveAttribute(
    "data-sha256",
    digest,
  );
  const embedded = await page.locator("#snapshot").textContent();
  expect(JSON.parse(embedded!)).toEqual(data);
  for (const [index, count] of counts.entries()) {
    if (index)
      await page
        .locator("label:has([value=filet]), label[for=filet]")
        .first()
        .click();
    await expect(page.locator("#count")).toHaveText(count + "/" + june.length);
  }
});

test("the published replay follows the selected edition through a change in grade", async ({
  page,
}) => {
  const data = await openExperiment(page, "rewind/?step=25");
  const at = (step: number) =>
    data.rewind.mini.filter(
      ([, ...flips]: number[]) => flips.filter((t) => t <= step).length % 2,
    ).length;
  await expect(page.locator("#rw-count")).toHaveText(
    at(25) + " of 500 would pass with a limit of 25 steps",
  );
  await page.locator("#rw-more").click();
  await expect(page.locator("#rw-count")).toHaveText(
    at(26) + " of 500 would pass with a limit of 26 steps",
  );
  await page.locator("#rw-reveal").click();
  await expect(page.locator("#rw-history")).toContainText("31–71 fail");
});

async function openExperiment(page: Page, path: string) {
  const { bytes, sha256 } = payload("waiting");
  const data = JSON.parse(bytes.toString());
  const { edition } = data;
  const study = projects.find((p) => p.id === "waiting")!;
  await openRevision(
    page,
    study.slug + path + "&edition=" + edition,
    expectedRevision(),
  );
  await expect(page.locator("#snapshot")).toHaveAttribute(
    "data-sha256",
    sha256,
  );
  await expect(page.locator("#view-tools")).toHaveAttribute(
    "data-edition",
    edition,
  );
  await expect(page.locator("#view-tools")).toBeVisible();
  expect(await page.locator("#snapshot").getAttribute("data-supplement")).toBe(
    supplement(),
  );
  expect(JSON.parse((await page.locator("#snapshot").textContent())!)).toEqual(
    data,
  );
  const core = page.getByRole("link", { name: "Core results (JSON)" });
  await expect(core).toHaveAttribute("href", `/dataviz/waiting-${sha256}.json`);
  if (!path.startsWith("rewind/")) {
    const digest = createHash("sha256").update(supplement()).digest("hex");
    const link = page.getByRole("link", {
      name: "Alternative estimates (JSON)",
    });
    await expect(link).toHaveAttribute(
      "href",
      `/dataviz/waiting-${digest}.json`,
    );
    await expect(link).toHaveAttribute("download");
  }
  return data;
}

test("the published race changes when a passing answer arrives between deadlines", async ({
  page,
}) => {
  await openExperiment(
    page,
    "first-back-or-first-green/?case=8&delay=5&decision=wait",
  );
  await expect(page.locator("#race-case")).toHaveValue("8");
  await expect(page.locator("#race-context")).toContainText("0 passed in time");
  await page.locator("#race-delay").press("ArrowRight");
  await page.locator("#race-wait").click();
  await expect(page.locator("#race-context")).toContainText("1 passed in time");
});

test("the published wait comparison changes with the remaining budget", async ({
  page,
}) => {
  await openExperiment(
    page,
    "still-running/?elapsed=10&left=10&decision=restart",
  );
  await expect(page.locator("#still-difference")).toContainText("+9.67");
  await page.locator("#still-left").fill("30");
  await expect(page.locator("#still-difference")).toContainText("−0.32");
  await expect(page.locator("#still-result")).toContainText(
    "No clear advantage",
  );
});

test("the published walk uses the selected station grid and a change of departure", async ({
  page,
}) => {
  const { bytes, sha256 } = payload(weather.id);
  const manifest = JSON.parse(bytes.toString());
  const revision = expectedRevision();
  const production =
    live ||
    JSON.parse(readFileSync(".prepared/build.json", "utf8")).profile ===
      "production";
  const id = production ? "17300009" : "29120001";
  const site = manifest.sites.find((row: { id: string }) => row.id === id);
  expect(site).toBeDefined();
  const grids: Response[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith("/stations/" + site.file) && response.ok())
      grids.push(response);
  });
  await openRevision(page, weather.slug, revision);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(page.locator("#weather-root")).toHaveAttribute(
    "data-sha256",
    sha256,
  );
  expect(grids.length).toBeGreaterThan(0);
  const grid = await grids.at(-1)!.body();
  expect(createHash("sha256").update(grid).digest("hex")).toBe(site.sha256);
  const slots = gunzipSync(grid);
  const [first, last] = manifest.edition.split("-").map(Number);
  const days: boolean[][] = [];
  for (let year = first; year <= last; year++) {
    for (let day = 10; day <= 16; day++) {
      const offset =
        ((Date.UTC(year, 0, day) - Date.UTC(first, 0, 1)) / 86400000) * 90;
      const readings = slots.subarray(offset, offset + 90);
      expect(readings.length).toBe(90);
      if (readings.includes(0)) continue;
      days.push(
        Array.from({ length: 61 }, (_, i) =>
          readings.subarray(i, i + 30).every((v) => v === 1 || v === 3),
        ),
      );
    }
  }
  const counts = (start: number) => [
    days.filter((day) => day[start]).length,
    days.filter((day) =>
      day.slice(Math.max(0, start - 10), start + 11).some(Boolean),
    ).length,
    days.filter((day) => day.some(Boolean)).length,
  ];
  const answer = page.locator("#answer strong");
  await expect(answer).toHaveText(counts(10).map(String));
  await page.locator("#departure").press("ArrowRight");
  await expect(page.locator("#departure")).toHaveValue("606");
  await expect(answer).toHaveText(counts(11).map(String));
  if (production) {
    await openRevision(
      page,
      weather.slug +
        "?station=17300009&comparer=75114001&edition=" +
        manifest.edition +
        "&revision=" +
        sha256,
      revision,
    );
    const pair = page.locator("#pair");
    await expect(pair.locator("caption")).toContainText("136 dates communes");
    await expect(pair.locator("tbody tr").last().locator("td")).toHaveText([
      "129",
      "129",
    ]);
    await expect(pair.locator(".overlap")).toContainText("123 jours sur 136");
    await expect(pair.locator(".overlap")).toContainText("116 jours");
    await expect(page.locator("#notice")).toBeHidden();
  }
  await openRevision(page, "./", revision);
  const story = page.locator(
    `article:has(a[href="${new URL(weather.slug, page.url()).pathname}"])`,
  );
  const rainy = days.filter((starts) => !starts.every(Boolean));
  const recovered = rainy.filter((starts) => starts.some(Boolean));
  await expect(story.locator("b")).toHaveText(
    `${recovered.length} de ces ${rainy.length} journées`,
  );
});
