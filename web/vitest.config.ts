import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: [["text", { skipFull: false }]],
      thresholds: { 100: true },
      include: ["src/lib/**/*.ts", "src/projects/**/*.ts"],
      exclude: [
        "**/*.test.ts",
        // The build loads prepared data. Playwright exercises DOM and canvas.
        "src/lib/download.ts",
        "src/lib/view-tools.ts",
        "src/projects/bytes/interactive.ts",
        "src/projects/bytes/*/index.ts",
        "src/projects/water/{data,interactive}.ts",
        "src/projects/figaro/{data,interactive}.ts",
        "src/projects/materials/{data,interactive}.ts",
        "src/projects/ports/{data,interactive}.ts",
        "src/projects/weather/{data,grid,interactive,locator,finder,view}.ts",
        "src/projects/waiting/data.ts",
        "src/projects/waiting/tools.ts",
        "src/projects/prices/data.ts",
        "src/projects/prices/interactive.ts",
        "src/projects/prices/export.ts",
      ],
    },
  },
});
