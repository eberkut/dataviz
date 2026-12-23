import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://eberkut.github.io",
  base: "/dataviz",
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
});
