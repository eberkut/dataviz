import { defineConfig } from "@playwright/test";

const live = process.env.LIVE === "1";
const baseURL = live
  ? "https://eberkut.github.io/dataviz/"
  : "http://127.0.0.1:4321/dataviz/";

export default defineConfig({
  testDir: "./tests",
  forbidOnly: !!process.env.CI,
  workers: 2,
  reporter: "line",
  use: {
    baseURL,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" } },
    {
      name: "webkit",
      use: {
        browserName: "webkit",
        hasTouch: true,
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  webServer: live
    ? undefined
    : {
        command:
          "npm run preview -- --host 127.0.0.1 --port 4321 --ignore-lock",
        url: baseURL,
        timeout: 30000,
      },
});
