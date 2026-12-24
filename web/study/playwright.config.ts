import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4386/dataviz/dehors-quand-meme/";

export default defineConfig({
  testMatch: "weather.spec.ts",
  workers: 2,
  forbidOnly: true,
  reporter: "line",
  use: {
    baseURL,
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium", timezoneId: "Europe/Paris" },
    },
    {
      name: "firefox",
      use: { browserName: "firefox", timezoneId: "America/Cayenne" },
    },
    {
      name: "webkit",
      use: {
        browserName: "webkit",
        timezoneId: "Asia/Tokyo",
        hasTouch: true,
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  webServer: {
    cwd: "..",
    command:
      "npm run study:preview -- --host 127.0.0.1 --port 4386 --ignore-lock",
    url: baseURL,
    timeout: 30000,
  },
});
