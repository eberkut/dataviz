import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { test } from "./site";

const route = "are-we-there-yet/still-running/";

test("wait and restart shares use the same pairs and the interval governs the verdict", async ({
  page,
}) => {
  await page.goto(route);
  const diff = page.locator("#still-difference");
  const grid = page.locator("#still-grid");
  const sample = page.locator("#still-sample");
  await expect(sample).toContainText("16,390 runs");
  await expect(sample).toContainText("65,560 pairs");
  expect(await page.locator(".still").ariaSnapshot()).not.toContain("19.04%");
  await expect(page.locator("#still-surface path")).toHaveCount(0);
  await page.locator("#still-restart").click();
  await expect(diff).toContainText("+9.67");
  await expect(page.locator("#still-setup")).toContainText("+11.23");
  await expect(page.locator("#still-bars")).toContainText("19.04%");
  await expect(page.locator("#still-bars")).toContainText("9.37%");
  await page.getByText("See the pair counts").click();
  await expect(page.locator("#still-counts td")).toHaveText([
    "3,247",
    "9,237",
    "2,899",
    "50,177",
  ]);
  await page.locator("#still-left").fill("30");
  await expect(diff).toContainText("−0.32");
  await expect(page.locator("#still-result")).toContainText(
    "No clear advantage",
  );
  await expect(page).toHaveURL(/left=30/);
  await page.reload();
  await expect(diff).toContainText("−0.32");
  await grid.press("ArrowLeft");
  await expect(page.locator("#still-left")).toHaveValue("29");
  await grid.press("ArrowDown");
  await expect(page.locator("#still-elapsed")).toHaveValue("11");
  await page.locator("#still-elapsed").fill("0");
  await expect(diff).toContainText("0.00");
  await page.locator("#still-reset").click();
  await expect(page.locator("#still-surface path")).toHaveCount(0);
  await page.goBack();
  await expect(page.locator("#still-elapsed")).toHaveValue("0");
});

test("the heatmap supports taps and table access on phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(route);
  await page.locator("#still-wait").click();
  await page.locator("#still-grid").click({ position: { x: 2, y: 2 } });
  await expect(page.locator("#still-left")).toHaveValue("1");
  await expect(page.locator("#still-elapsed")).toHaveValue("0");
  await page.getByText("How the comparison works").click();
  await page.getByText("See the pair counts").click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const audit = await new AxeBuilder({ page }).include(".still").analyze();
  expect(
    audit.violations.filter((v) => ["critical", "serious"].includes(v.impact!)),
  ).toEqual([]);
});

test("typed times use the same bounds as links, and moving invalidates exports", async ({
  page,
}) => {
  await page.goto(route);
  const left = page.locator("#still-left");
  await expect(left).toBeEnabled();
  await left.selectText();
  await left.pressSequentially("46");
  await page.locator("#still-wait").click();
  await expect(left).toHaveValue("45");
  await expect(page.locator("#still-difference")).toContainText("−2.20");
  const download = page.waitForEvent("download");
  await page.locator("#view-svg").click();
  await download;
  await expect(page.locator("#view-download")).toBeVisible();
  await page.locator("#still-grid").press("ArrowDown");
  await expect(page.locator("#view-download")).toBeHidden();
  await expect(page.locator("#still-elapsed")).toHaveValue("11");
});

test("keyboard and assistive activation edit the budget without changing the answer", async ({
  page,
}) => {
  await page.goto(route + "?elapsed=20&left=45");
  const board = page.locator("#still-grid");
  const result = page.locator("#still-result");
  await expect(board).toHaveAccessibleName(
    "Edit time budget · 20 gone, 45 left",
  );
  const audit = await new AxeBuilder({ page })
    .include(".still")
    .withRules(["label-content-name-mismatch"])
    .analyze();
  expect(audit.violations).toEqual([]);
  for (const action of ["initial", "restart", "reset"]) {
    if (action !== "initial") await page.locator("#still-" + action).click();
    if (action === "restart") {
      await board.press("ArrowRight");
      await expect(page.locator("#still-difference")).toContainText("−3.58");
    }
    const before = page.url();
    const answer = await result.textContent();
    for (const key of ["Enter", "Space", "assistive"]) {
      if (key === "assistive")
        await board.evaluate((button: HTMLButtonElement) => button.click());
      else await board.press(key);
      await expect(page.locator("#still-elapsed")).toBeFocused();
      await expect(page).toHaveURL(before);
      await expect(result).toHaveText(answer!);
      await expect(board).toHaveAccessibleName(
        action === "reset"
          ? "Edit time budget · 10 gone, 10 left"
          : "Edit time budget · 20 gone, 45 left",
      );
    }
  }
});

test("the open method keeps worked answers hidden before a choice and on Back", async ({
  page,
}) => {
  await page.goto(route + "?elapsed=30&left=10");
  await page.getByText("How the comparison works").click();
  const example = page.getByText(/At 30 minutes elapsed/);
  const tie = page.getByText(/At zero minutes/);
  await expect(example).toBeHidden();
  await expect(tie).toBeHidden();
  await page.locator("#still-wait").click();
  await expect(example).toBeVisible();
  await expect(page.locator("#still-leverage")).toBeVisible();
  await expect(tie).toBeVisible();
  await page.goBack();
  await expect(page.getByText(/The 95% interval applies/)).toBeVisible();
  await expect(example).toBeHidden();
  await expect(tie).toBeHidden();
});

test("one status explains both estimates and keeps the reader’s choice separate", async ({
  page,
}) => {
  await page.goto(route);
  const compare = page.locator("#still-compare");
  const status = page.locator(".still").getByRole("status");
  await expect(compare).toBeHidden();
  await page.locator("#still-wait").click();
  await expect(status).toHaveAttribute("aria-atomic", "true");
  await expect(status).toContainText("+8.77");
  await expect(status).not.toContainText("reverse");
  await compare.press("Enter");
  await expect(status).toContainText(
    "Counting each task equally: −5.89 points. No interval calculated.",
  );
  await expect(status).toContainText("You chose to wait.");
  await expect(page).toHaveURL(/elapsed=30&left=10&decision=wait/);
  await page.goBack();
  await expect(status).toContainText("+8.77");
  await page.goForward();
  await page.locator("#still-left").fill("17");
  await expect(status).toContainText("+4.88");
  await expect(status).toContainText(
    "Counting each task equally: −9.82 points. No interval calculated.",
  );
  await page.locator("#still-reset").click();
  await expect(status).not.toContainText("Restarting");
  await expect(compare).toBeHidden();
});

test("elapsed time changes task support, and weighting can reverse the gap", async ({
  page,
}) => {
  await page.goto(route);
  await expect(page.locator("#still-sample")).toContainText("89 tasks");
  await page.locator("#still-elapsed").fill("30");
  await page.locator("#still-restart").click();
  await expect(page.locator("#still-sample")).toContainText(
    "4,040 runs · 79 tasks · 16,160 pairs",
  );
  await expect(page.locator("#still-difference")).toContainText("+6.50");
  await expect(page.locator("#still-sensitivity")).toContainText("−5.89");
  await expect(page.locator("#still-result")).toContainText(
    "Counting each task equally favours restarting.",
  );
  await expect(page.locator("#still-restart")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("#still-wait")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  const download = page.waitForEvent("download");
  await page.locator("#view-svg").click();
  await download;
  const svg = decodeURIComponent(
    (await page.locator("#view-download").getAttribute("href"))!,
  );
  for (const value of [
    "79 tasks",
    "Each ongoing run counts once",
    "+6.50",
    "Counting each task equally: −5.89 points. No interval calculated.",
    "You chose to restart.",
  ])
    expect(svg).toContain(value);
});

test("the four map edges stay bounded and zero elapsed is a structural tie", async ({
  page,
}) => {
  await page.goto(route);
  const grid = page.locator("#still-grid");
  await page.locator("#still-wait").click();
  for (const elapsed of [0, 30]) {
    for (const left of [1, 45]) {
      await page.locator("#still-elapsed").fill(String(elapsed));
      await page.locator("#still-left").fill(String(left));
      await grid.press(elapsed === 0 ? "ArrowUp" : "ArrowDown");
      await grid.press(left === 1 ? "ArrowLeft" : "ArrowRight");
      await expect(page.locator("#still-elapsed")).toHaveValue(String(elapsed));
      await expect(page.locator("#still-left")).toHaveValue(String(left));
      if (elapsed === 0) {
        await expect(page.locator("#still-result")).toContainText("Exact tie");
        await expect(page.locator("#still-interval")).toBeEmpty();
      } else
        await expect(page.locator("#still-interval")).toContainText(
          "95% interval for this cell",
        );
    }
  }
  const result = page.locator("#still-result");
  await expect(result).toContainText("Restarting leads");
  const pattern = (element: Element) =>
    getComputedStyle(element, "::before").backgroundImage;
  const restart = await page
    .getByText("Restart ahead", { exact: true })
    .evaluate(pattern);
  expect(restart).not.toBe("none");
  expect(await result.evaluate(pattern)).toBe(restart);
  await page.getByRole("button", { name: "Decrease minutes left" }).click();
  await expect(page.locator("#still-left")).toHaveValue("44");
  await page.getByRole("button", { name: "Decrease minutes elapsed" }).click();
  await expect(page.locator("#still-elapsed")).toHaveValue("29");
});

test("enlarged text keeps the verdict and time controls within the page", async ({
  page,
}) => {
  await page.goto(route + "?decision=wait");
  await page.addStyleTag({ content: ":root {font-size:200%}" });
  await page.getByText("See the pair counts").click();
  await page.getByText("How the comparison works").click();
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 760 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

test("the disagreement map tracks both estimates and never reveals them before a choice", async ({
  page,
}) => {
  await page.goto(route + "?elapsed=30&left=10");
  const map = page.locator("#still-reversals");
  const region = page.locator("#still-opposite path");
  await expect(map).toBeHidden();
  await expect(region).toHaveCount(0);
  await page.locator("#still-wait").click();
  await expect(map).toBeVisible();
  await expect(page.locator("#still-total")).toContainText("486 of 1,350");
  await expect(page.locator("#still-uncertain")).toContainText(
    "247 of those 486",
  );
  await expect(page.locator("#still-pair")).toContainText("+6.50");
  await expect(page.locator("#still-pair")).toContainText("−5.89");
  const dots = page.locator("#still-gap-plot circle");
  await expect(dots).toHaveCount(2);
  const positions = await dots.evaluateAll((nodes) =>
    nodes.map((n) => parseFloat(n.getAttribute("cx")!)),
  );
  expect(positions[0]).toBeGreaterThan(50);
  expect(positions[1]).toBeLessThan(50);
  const cells = await region.first().evaluate((path: SVGPathElement) =>
    [
      [95, 305],
      [95, 105],
      [95, 5],
    ].map(([x, y]) => path.isPointInFill(new DOMPoint(x, y))),
  );
  expect(cells).toEqual([true, false, false]);
  await map.press("ArrowRight");
  await expect(page.locator("#still-left")).toHaveValue("11");
  await expect(page.locator("#still-reading")).toContainText("+6.21");
  await expect(page.locator("#still-pair")).toContainText("−6.95");
  await expect(page.locator(".still-cross")).toHaveCount(2);
  for (const cross of await page.locator(".still-cross").all())
    await expect(cross).toHaveAttribute("transform", "translate(105 305)");
  await map.click({ position: { x: 2, y: 2 } });
  await expect(page.locator("#still-result")).toContainText("Exact tie");
  await page.locator("#still-reset").click();
  await expect(map).toBeHidden();
  await expect(region).toHaveCount(0);
  await expect(dots).toHaveCount(0);
});

test("opposite estimates can still leave the lead uncertain", async ({
  page,
}) => {
  await page.goto(route + "?elapsed=5&left=29&decision=wait");
  await expect(page.locator("#still-pair")).toContainText("−0.0004");
  await expect(page.locator("#still-range")).toContainText(
    "−0.0041 to +1.41 points. No clear lead.",
  );
});

test("a reversal does not establish a lead when the run interval includes zero", async ({
  page,
}) => {
  await page.goto(route + "?elapsed=30&left=28&decision=wait");
  await expect(page.locator("#still-result")).toContainText(
    "No clear advantage",
  );
  await expect(page.locator("#still-reading")).toContainText("−3.82 to +4.31");
  await expect(page.locator("#still-sensitivity")).toHaveText(
    "Counting each task equally: −12.75 points. No interval calculated.",
  );
  const overlay = page.locator("#still-opposite path").last();
  expect(
    await overlay.evaluate((path: SVGPathElement) =>
      path.isPointInFill(new DOMPoint(275, 305)),
    ),
  ).toBe(true);
  const download = page.waitForEvent("download");
  await page.locator("#view-svg").click();
  await download;
  const svg = decodeURIComponent(
    (await page.locator("#view-download").getAttribute("href"))!,
  );
  expect(svg).toContain(
    "Counting each task equally: −12.75 points. No interval calculated.",
  );
  expect(svg).toContain("247 of those 486");
  expect(svg).toContain(
    "In all 486, the gap favours waiting by run and restarting by task.",
  );
  expect(svg).toContain(
    await page.locator("#still-boundary").getAttribute("d"),
  );
});

test("the stepped edge separates a waiting lead from an unclear result below the tie row", async ({
  page,
}) => {
  await page.goto(route + "?elapsed=10&left=17");
  const edge = page.locator("#still-boundary");
  await expect(edge).not.toHaveAttribute("d");
  await page.locator("#still-wait").click();
  await expect(page.locator("#still-direction")).toContainText(
    "In all 486, the gap favours waiting by run and restarting by task.",
  );
  await expect(page.locator("#still-result")).toContainText("Waiting leads");
  await expect(page.locator("#still-difference")).toContainText("+2.93");
  expect(
    await edge.evaluate((path: SVGPathElement) =>
      [
        [170, 105],
        [155, 10],
        [160, 105],
      ].map(([x, y]) => path.isPointInStroke(new DOMPoint(x, y))),
    ),
  ).toEqual([true, true, false]);
  await page.locator("#still-grid").press("ArrowRight");
  await expect(page.locator("#still-difference")).toContainText("+2.42");
  await expect(page.locator("#still-result")).toContainText(
    "No clear advantage",
  );
  await page.locator("#still-reset").click();
  await expect(edge).not.toHaveAttribute("d");
  await expect(page.locator("#still-direction")).toBeEmpty();
});
