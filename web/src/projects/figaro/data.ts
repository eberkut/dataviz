import raw from "../../../.prepared/figaro.json";
import build from "../../../.prepared/build.json";
import { parseSnapshot, select } from "./model";
import { defaults } from "./state";

export const { edition, sha256 } = build.datasets.figaro;
const full = parseSnapshot(raw);
if (full.edition !== edition) throw Error("FIGARO edition mismatch");
const { year, industry } = defaults;
export const data = {
  edition: full.edition,
  accounts: { [year]: { [industry]: full.accounts[year][industry] } },
};
export const opening = select(data, defaults);
