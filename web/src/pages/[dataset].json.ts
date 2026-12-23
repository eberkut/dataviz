import { readFile } from "node:fs/promises";
import type { APIRoute } from "astro";
import build from "../../.prepared/build.json";
import { datasetStem, projects } from "../lib/registry";

export function getStaticPaths() {
  const datasets: Record<string, { sha256: string }> = build.datasets;
  return projects.map((project) => {
    const data = datasets[project.id];
    if (!data || !/^[a-z][a-z0-9-]*$/.test(project.id))
      throw Error("Invalid or missing dataset for " + project.id);
    return {
      params: { dataset: datasetStem(project, data.sha256) },
      props: { id: project.id },
    };
  });
}

export const GET: APIRoute = async ({ props }) =>
  new Response(await readFile(`.prepared/${props.id}.json`, "utf8"), {
    headers: { "Content-Type": "application/json" },
  });
