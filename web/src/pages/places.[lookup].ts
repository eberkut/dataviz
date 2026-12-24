import { readFileSync } from "node:fs";
import { expanded } from "../projects/weather/data";
export const getStaticPaths = () =>
  expanded ? [{ params: { lookup: "json" } }] : [];
export const GET = () =>
  new Response(readFileSync(".prepared/weather-assets/places.json", "utf8"), {
    headers: { "Content-Type": "application/json" },
  });
