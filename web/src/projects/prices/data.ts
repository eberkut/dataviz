import raw from "../../../.prepared/prices.json";
import { snapshot } from "./schema";
export const data = snapshot.parse(raw);
export const start = data.weeks[0]!;
export const end = data.weeks.at(-1)!;
export const years = start.slice(0, 4) + "–" + end.slice(0, 4);
