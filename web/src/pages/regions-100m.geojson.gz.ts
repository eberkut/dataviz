import { readFileSync } from "node:fs";
export const GET = () =>
  new Response(
    new Uint8Array(
      readFileSync(".prepared/weather-assets/regions-100m.geojson.gz"),
    ),
    { headers: { "Content-Type": "application/gzip" } },
  );
