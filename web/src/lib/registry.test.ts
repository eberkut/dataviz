import { expect, it } from "vitest";
import metadata from "./projects.json";
import {
  projectRoutes,
  datasetStem,
  href,
  projectById,
  projects,
  routes,
  sourceRoot,
} from "./registry";

it("pins source links to the build commit when available", () => {
  const hash = "a".repeat(40);
  expect(sourceRoot(hash)).toBe(
    "https://github.com/eberkut/dataviz/blob/" + hash + "/",
  );
  expect(sourceRoot("local")).toBe(
    "https://github.com/eberkut/dataviz/blob/main/",
  );
});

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

it("keeps experiment URLs within one project", () => {
  const sample = {
    ...projects[0],
    slug: "demo/",
    experiments: ["one/", "two/a/"],
  };
  expect([...projectRoutes([sample]).keys()]).toEqual([
    "demo/",
    "demo/one/",
    "demo/two/a/",
  ]);
  expect(() => href("demo/one/")).toThrow();
  for (const slug of ["about/", "../", "a/b/"])
    expect(() => projectRoutes([{ ...sample, slug }])).toThrow();
  for (const part of [
    "one/",
    "",
    "a",
    "/",
    "../",
    "a//b/",
    "a%2fb/",
    "a?b/",
    "A/",
  ])
    expect(() =>
      projectRoutes([{ ...sample, experiments: ["one/", part] }]),
    ).toThrow();
});
