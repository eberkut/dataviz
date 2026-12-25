import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export async function expectAccessible(
  page: Page,
  { scope, seriousOnly }: { scope?: string; seriousOnly?: boolean } = {},
) {
  const audit = new AxeBuilder({ page });
  if (scope) audit.include(scope);
  const { violations } = await audit.analyze();
  const failures = seriousOnly
    ? violations.filter(
        ({ impact }) => impact === "critical" || impact === "serious",
      )
    : violations;
  expect(
    failures.map(({ id, nodes }) => [
      id,
      nodes.map(({ target, failureSummary }) => [target, failureSummary]),
    ]),
  ).toEqual([]);
}
