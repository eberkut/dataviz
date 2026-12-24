import { coverage, dates, type State } from "./model";
import { gridSize, type Site } from "./stations";

export type Place = [
  code: string,
  name: string,
  postcodes: string[],
  lon: number,
  lat: number,
];
export type Point = [lon: number, lat: number];
export type Candidate = Site & { days: Uint8Array; sourceName?: string };
const first = Date.UTC(2006, 0, 1);
const day = 86400000;

// One bit per local day. Rain amounts and partial days are never inferred from this index.
export function completeDays(grid: Uint8Array) {
  const mask = new Uint8Array(Math.ceil(gridSize / 90 / 8));
  for (let i = 0; i < gridSize / 90; i++) {
    if (!grid.subarray(i * 90, i * 90 + 90).includes(0))
      mask[i >> 3] |= 1 << (i & 7);
  }
  return mask;
}

export function supportFor(
  state: Pick<State, "date" | "days">,
  reference?: Candidate,
) {
  const rows = dates(state).map((date) => ({
    date,
    index: (Date.parse(date) - first) / day,
  }));
  const known = (site: Candidate, index: number) =>
    site.days[index >> 3] & (1 << (index & 7));
  const common = reference
    ? rows.filter((r) => known(reference, r.index))
    : rows;
  return (site: Candidate) =>
    coverage(
      common.filter((r) => known(site, r.index)),
      rows.length,
    );
}

export function distance([lon, lat]: Point, site: Site) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((site.latitude - lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) *
      Math.cos(site.latitude * rad) *
      Math.sin(((site.longitude - lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("œ", "oe")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\bst\b/g, "saint")
    .replace(/\bste\b/g, "sainte");
}

export function placeSearch(places: Place[]) {
  const rows = places.map((place) => ({ place, key: normalize(place[1]) }));
  return (query: string) => {
    const text = normalize(query);
    if (text.length < 2) return [];
    const postal = /^\d+$/.test(text);
    return rows
      .filter(({ place, key }) =>
        postal
          ? place[2].some((code) => code.startsWith(text))
          : key.includes(text),
      )
      .sort(
        (a, b) =>
          Number(b.key === text) - Number(a.key === text) ||
          Number(b.key.startsWith(text)) - Number(a.key.startsWith(text)) ||
          a.place[1].localeCompare(b.place[1], "fr"),
      )
      .map((row) => row.place);
  };
}
