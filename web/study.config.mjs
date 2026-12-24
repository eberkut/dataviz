import { defineConfig } from "astro/config";
import site from "./astro.config.mjs";

// A separate entry point keeps unapproved routes and assets out of Pages.
export default defineConfig({
  ...site,
  srcDir: "./study",
  publicDir: "./study/public",
  outDir: "./.local/study",
  cacheDir: "./.local/study-cache",
});
