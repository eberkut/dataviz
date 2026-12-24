import { type Cell, ratio } from "./model";
export const flags = {
  "": "",
  i: "imputed",
  e: "estimated",
  ei: "estimated, imputed",
};

export function footprintRatio(RMC: Cell, DE: Cell) {
  const multiple = ratio(RMC, DE);
  return multiple === null
    ? ""
    : multiple < 1
      ? multiple.toLocaleString("en-GB", {
          style: "percent",
          maximumSignificantDigits: 4,
        }) + " of"
      : multiple.toLocaleString("en-GB", { maximumSignificantDigits: 4 }) +
        " times";
}
