const { chromium } = require("@playwright/test");

const projects = require("./src/lib/projects.json");
const base = "http://127.0.0.1:4321/dataviz/";

module.exports = {
  ci: {
    collect: {
      chromePath: chromium.executablePath(),
      startServerCommand:
        "npm run preview -- --host 127.0.0.1 --port 4321 --ignore-lock",
      startServerReadyPattern: "127.0.0.1:4321",
      url: [
        base,
        ...projects
          .filter((project) => project.active)
          .flatMap((project) =>
            ["", ...project.experiments].map(
              (path) => base + project.slug + path,
            ),
          ),
      ],
      numberOfRuns: 3,
      settings: { chromeFlags: "--headless" },
    },
    assert: {
      includePassedAssertions: true,
      aggregationMethod: "median",
      assertions: {
        "categories:accessibility": [
          "error",
          { minScore: 0.95, aggregationMethod: "pessimistic" },
        ],
        "categories:performance": ["warn", { minScore: 0.9 }],
        "cumulative-layout-shift": ["warn", { maxNumericValue: 0.1 }],
        "errors-in-console": ["error", { aggregationMethod: "pessimistic" }],
      },
    },
  },
};
