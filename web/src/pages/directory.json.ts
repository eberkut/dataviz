import { readFileSync } from "node:fs";
export const GET = () =>
  new Response(
    readFileSync(".prepared/weather-assets/directory.json", "utf8"),
    { headers: { "Content-Type": "application/json" } },
  );
