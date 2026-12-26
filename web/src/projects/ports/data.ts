import raw from "../../../.prepared/ports.json";
import build from "../../../.prepared/build.json";
import { createModel, parseSnapshot } from "./model";

export const { edition, sha256 } = build.datasets.ports;
export const data = parseSnapshot(raw);
if (data.edition !== edition) throw Error("Ports edition mismatch");
export const model = createModel(data);
export const opening = model.select();
