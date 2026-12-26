import {
  expect,
  test as base,
  type Page,
  type Request,
} from "@playwright/test";

import metadata from "../src/lib/projects.json" with { type: "json" };

export const projects = metadata.filter((project) => project.active);
export const prices = projects.find((project) => project.id === "prices")!;

export const blockedScripts = new WeakSet<Request>();

const pageFailures = new WeakMap<Page, string[]>();

// Preserve failures from earlier successful visits in the same test.
export function beginVisit(page: Page) {
  const failures = pageFailures.get(page)!;
  const start = failures.length;
  return { discardStaleFailures: () => failures.splice(start).length };
}

export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const failures: string[] = [];
    pageFailures.set(page, failures);
    page.on("pageerror", (error) => failures.push(error.message));
    page.on("requestfailed", (request) => {
      if (!blockedScripts.has(request)) failures.push(request.url());
    });
    page.on("response", (response) => {
      if (response.status() >= 400) failures.push(response.url());
    });
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(baseURL!)) return route.continue();
      failures.push(url);
      return route.abort();
    });
    await use(page);
    expect(failures).toEqual([]);
  },
});

export async function openPrices(page: Page) {
  // Keep the paired example explicit, independently of the catalogue landing page.
  await page.goto(prices.slug + "?produit=courgette&mois=6");
  await waitForPrices(page);
}

export async function waitForPrices(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () => performance.getEntriesByName("chart-ready").length > 0,
  );
}

export async function openPortFilters(page: Page) {
  const filters = page.locator("#filters");
  if (!(await filters.evaluate((node: HTMLDetailsElement) => node.open)))
    await filters.locator("summary").click();
}
