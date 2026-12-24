import { readFileSync } from "node:fs";
import { expect, type Page, type Route } from "@playwright/test";
import { blockedScripts, projects } from "./site";

export const path = projects.find((p) => p.id === "weather")!.slug;
export const production =
  JSON.parse(readFileSync(".prepared/build.json", "utf8")).profile ===
  "production";

export async function openWeather(page: Page, query = "") {
  await page.goto(path + query);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
  await expect(page.locator("#results")).toBeVisible();
}

export function offline(route: Route) {
  blockedScripts.add(route.request());
  return route.abort();
}
