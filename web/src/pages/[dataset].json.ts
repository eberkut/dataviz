import { readFile } from "node:fs/promises";
import type { APIRoute } from "astro";
import build from "../../.prepared/build.json";
import { datasetStem, projects } from "../lib/registry";

export function getStaticPaths() {
  const datasets: Record<
    string,
    { sha256: string; supplementSha256?: string }
  > = build.datasets;
  return projects.flatMap((project) => {
    const data = datasets[project.id];
    if (!data || !/^[a-z][a-z0-9-]*$/.test(project.id))
      throw Error("Invalid or missing dataset for " + project.id);
    const download = (id: string, digest: string) => ({
      params: { dataset: datasetStem(project, digest) },
      props: { id },
    });
    const paths = [download(project.id, data.sha256)];
    if (data.supplementSha256)
      paths.push(download(project.id + ".supplement", data.supplementSha256));
    return paths;
  });
}

export const GET: APIRoute = async ({ props }) =>
  new Response(await readFile(`.prepared/${props.id}.json`, "utf8"), {
    headers: { "Content-Type": "application/json" },
  });
