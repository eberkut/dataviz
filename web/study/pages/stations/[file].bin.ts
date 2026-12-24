import { sites, type Site } from "../../../src/projects/weather/stations";
import { stationFile } from "../../grid";

export function getStaticPaths() {
  return sites.map((site) => ({
    params: { file: site.file.slice(0, -4) },
    props: { site },
  }));
}
export function GET({ props }: { props: { site: Site } }) {
  return new Response(new Uint8Array(stationFile(props.site).file), {
    headers: { "Content-Type": "application/octet-stream" },
  });
}
