import { type Cell, ratio } from "./model";
export const furnitureNote =
  "Eurostat groups furniture with other goods, including jewellery. It gives no figure for furniture alone.";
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

export const number = new Intl.NumberFormat("en-GB");
export function exact(c: Cell, unit = "") {
  return (
    (c.t === null ? "Unavailable" : number.format(c.t) + unit) +
    (c.flags ? " (" + flags[c.flags] + ")" : "")
  );
}
export function share(f: number | null) {
  if (f === null) return "—";
  if (f && Math.abs(f) < 0.0005)
    return f.toLocaleString("en-GB", {
      style: "percent",
      maximumSignificantDigits: 1,
    });
  return (100 * f).toFixed(1) + "%";
}
export function tonnes(c: Cell) {
  if (c.t === null) return "—";
  return (
    (Math.abs(c.t) < 10000
      ? number.format(c.t) + " t"
      : (c.t / 1e6).toFixed(2) + " Mt") +
    (c.flags ? " (" + flags[c.flags] + ")" : "")
  );
}
