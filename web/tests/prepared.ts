import build from "../.prepared/build.json" with { type: "json" };
import { test } from "./site";

// Decide eligibility before Playwright creates a page. Live checks run without a local build.
export const fixtures = build.profile === "fixtures";
export const production = build.profile === "production";
export const fixtureTest = fixtures ? test : test.skip;
export const productionTest = production ? test : test.skip;
