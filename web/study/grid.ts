import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import {
  type Site,
  validateGrid,
  validateSite,
  gridSize,
} from "../src/projects/weather/stations";

export function stationFile(site: Site) {
  validateSite(site);
  const file = readFileSync("../data/weather/study/" + site.file);
  if (
    file.length !== site.bytes ||
    createHash("sha256").update(file).digest("hex") !== site.sha256
  )
    throw Error("Station file does not match manifest");
  const grid = validateGrid(gunzipSync(file, { maxOutputLength: gridSize }));
  return { file, grid };
}
