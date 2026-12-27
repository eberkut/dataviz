import { basePath } from "./base";
import metadata from "./projects.json";

export const projects = metadata.filter((project) => project.active);
export type Project = Omit<(typeof projects)[number], "experiments"> & {
  experiments: string[];
};
export function datasetStem(project: Project, digest: string) {
  return project.id + "-" + digest;
}
export function projectById(id: string) {
  const project = projects.find((item) => item.id === id);
  if (!project) throw Error("No active project for " + id);
  return project;
}
export function projectRoutes(items: Project[]) {
  const pages = new Map<string, Project>();
  for (const project of items) {
    const { slug, experiments } = project;
    if (!/^[a-z0-9-]+\/$/.test(slug) || slug === "about/")
      throw Error("Invalid project slug");
    for (const path of [slug, ...experiments.map((part) => slug + part)]) {
      if (!/^(?:[a-z0-9-]+\/)+$/.test(path) || pages.has(path))
        throw Error("Invalid or duplicate page");
      pages.set(path, project);
    }
  }
  return pages;
}
export const pages = projectRoutes(projects);
export const routes = ["", "about/", ...pages.keys()];
export const repository = "https://github.com/eberkut/dataviz";
export function sourceRoot(revision: string) {
  return (
    repository +
    "/blob/" +
    (/^[a-f0-9]{40}$/.test(revision) ? revision : "main") +
    "/"
  );
}
export function href(path = "") {
  if (
    !routes.includes(path) &&
    !/^(?:previews\/[a-z0-9-]+\.png|[a-z0-9-]+\.[a-z]+)$/.test(path)
  )
    throw Error("Invalid site path");
  return basePath + path;
}
