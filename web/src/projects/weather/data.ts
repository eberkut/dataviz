import { readFileSync } from "node:fs";
import build from "../../../.prepared/build.json";
import { stationFile } from "./grid";
import { displaySite } from "./names";
import { readState, study, edition } from "./model";
import type { Site } from "./stations";

const manifest: {
  scope?: string;
  sites: Site[];
  retrieved: string;
  edition: string;
} = JSON.parse(readFileSync(".prepared/weather.json", "utf8"));
if (manifest.edition !== edition || build.datasets.weather.edition !== edition)
  throw Error("Weather edition mismatch");
export const { retrieved } = manifest;
export const expanded = manifest.scope === "national";
export const sites = manifest.sites;
const opening = expanded ? sites.find((s) => s.id === "17300009") : sites[0];
if (!opening) throw Error("Missing opening station");
export const site = expanded ? displaySite(opening) : opening;
export const stations = ".prepared/weather-assets/stations/";
export const initial = study(
  stationFile(stations, site).grid,
  readState(new URLSearchParams(), [site.id]),
);
