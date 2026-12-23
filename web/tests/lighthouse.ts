import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const cli = fileURLToPath(import.meta.resolve("@lhci/cli/src/cli.js"));
function run(command: string, ...options: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [cli, command, "--config=lighthouserc.cjs", ...options],
      { stdio: "inherit" },
    );
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error("Lighthouse " + command + " failed")),
    );
  });
}

// Use the same pinned Chromium as the browser tests. Let Chrome select its
// debugging port in a fresh profile instead of probing a developer's browser.
const profile = await mkdtemp(join(tmpdir(), "dataviz-lighthouse-"));
try {
  const context = await chromium.launchPersistentContext(profile, {
    args: ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"],
  });
  try {
    const endpoint = await readFile(
      join(profile, "DevToolsActivePort"),
      "utf8",
    );
    const port = Number(endpoint.split("\n")[0]);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error("Missing browser port");
    await run("collect", "--settings.port=" + port);
  } finally {
    await context.close();
  }
} finally {
  await rm(profile, { recursive: true, force: true });
}
await run("assert");
