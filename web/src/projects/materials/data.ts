import raw from "../../../.prepared/materials.json";
import build from "../../../.prepared/build.json";
import { parse } from "./schema";
import { readState } from "./model";

export const data = parse(raw);
export const { edition, sha256 } = build.datasets.materials;
if (data.edition !== edition) throw Error("Materials edition mismatch");
export const initial = readState(new URLSearchParams(), data);
