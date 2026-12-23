import { expect, it } from "vitest";
import metadata from "./projects.json";
import { datasetStem, href, projectById, projects, routes } from "./registry";

it("keeps the active catalog, routes and data assets in sync", () => {
  expect(projects).toEqual(metadata.filter((p) => p.active));
  expect(new Set(routes).size).toBe(routes.length);
  for (const project of projects) {
    expect(projectById(project.id)).toBe(project);
    expect(routes).toContain(project.slug);
    expect(href(project.image)).toMatch(/\.(svg|png|webp)$/);
    expect(href(datasetStem(project, "abcd") + ".json")).toContain(
      project.id + "-abcd.json",
    );
  }
  expect(() => projectById("")).toThrow("No active project");
});

it("keeps links inside the configured site prefix", () => {
  expect(href()).toBe("/");
  for (const path of ["https://example.org", "/a", "../b", "x%2fy"])
    expect(() => href(path)).toThrow();
});
