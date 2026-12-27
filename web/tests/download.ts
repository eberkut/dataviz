import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";

export async function downloadFile(page: Page, selector: string) {
  const event = page.waitForEvent("download");
  await page.locator(selector).click();
  return event;
}

export async function downloadBytes(
  page: Page,
  selector: string,
  filename?: string,
) {
  const file = await downloadFile(page, selector);
  if (filename) expect(file.suggestedFilename()).toBe(filename);
  return readFile(await file.path());
}

export async function svgContents(page: Page, selector: string) {
  const file = await downloadBytes(page, selector);
  return page.evaluate((source) => {
    const svg = new DOMParser().parseFromString(source, "image/svg+xml");
    if (svg.querySelector("parsererror")) throw Error("Invalid SVG");
    return {
      description: svg.querySelector("desc")?.textContent,
      text: Array.from(
        svg.querySelectorAll("text"),
        (node) => node.textContent,
      ).join(" "),
    };
  }, file.toString());
}

// Keep the full raster in the browser. Each chart checks its own marks.
export async function viewPixels(page: Page, prefix = "view-") {
  const file = await downloadFile(page, "#" + prefix + "png");
  expect(file.suggestedFilename()).toMatch(/\.png$/);
  return page
    .locator("#" + prefix + "download")
    .evaluateHandle(async (link: HTMLAnchorElement) => {
      const image = new Image();
      image.src = link.href;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    });
}
