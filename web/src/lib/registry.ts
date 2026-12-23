import metadata from "./projects.json";

export const projects = metadata.filter((project) => project.active);
export type Project = (typeof projects)[number];
export function datasetStem(project: Project, digest: string) {
  return project.id + "-" + digest;
}
export function projectById(id: string) {
  const project = projects.find((item) => item.id === id);
  if (!project) throw Error("No active project for " + id);
  return project;
}
export const routes = ["", "about/", ...projects.map((p) => p.slug)];
export const repository = "https://github.com/eberkut/dataviz";
export function href(path = "") {
  if (path && !/^[a-z0-9-]+(?:\.[a-z]+|\/)?$/.test(path))
    throw Error("Invalid site path");
  return import.meta.env.BASE_URL.replace(/\/?$/, "/") + path;
}
