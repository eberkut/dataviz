import { sites, stations } from "../../projects/weather/data";
import { stationFile } from "../../projects/weather/grid";
import type { Site } from "../../projects/weather/stations";

export function getStaticPaths() {
  return sites.map((site) => ({
    params: { file: site.file.slice(0, -4) },
    props: { site },
  }));
}
export function GET({ props }: { props: { site: Site } }) {
  return new Response(new Uint8Array(stationFile(stations, props.site).file), {
    headers: { "Content-Type": "application/octet-stream" },
  });
}
