import raw from "../../../.prepared/water.json";
import build from "../../../.prepared/build.json";
import { parseSnapshot, select } from "./model";
import { defaults } from "./state";

export const { edition, sha256 } = build.datasets.water;
export const data = parseSnapshot(raw);
if (data.edition !== edition) throw Error("Water edition mismatch");
export const opening = select(data, defaults);
