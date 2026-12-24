import { normalize } from "./search";
import type { Site } from "./stations";
// Keep the source name searchable even when a station suffix is a network code.
function displayName(name: string) {
  const [town, suffix] = name.split(" (");
  const short = suffix
    ?.replace(/\)$/, "")
    .replace(/_AERO$/, " Aéroport")
    .replace(/(?:_SAPC|_DOUBLE|_CA28|_RA| S A| SA| RAD| SYN)$/, "");
  const townKey = normalize(town).replace(/^(le|la|les) /, "");
  const label =
    short &&
    normalize(short) !== townKey &&
    normalize(short) !== normalize(town)
      ? town + " (" + short + ")"
      : town;
  return label
    .toLowerCase()
    .replace(/(^|[- (’'])\p{L}/gu, (word) => word.toUpperCase())
    .replace(
      /-(De|La|Les|Le|Du|Des|Sur|Sous|Au|En|Lès|Aux|Et|D|L)(?=[-’'])/g,
      (word) => word.toLowerCase(),
    );
}

const names: Record<string, string> = {
  "29120001": "Lanvéoc",
  "29163003": "Pleyber-Christ",
  "22016001": "Île-de-Bréhat",
  "17300009": "La Rochelle–Île de Ré",
  "75114001": "Paris–Montsouris",
  "75116008": "Paris–Longchamp",
  "36136001": "Murs (Indre)",
  "84085004": "Murs (Vaucluse)",
};

export function displaySite(site: Site) {
  return {
    ...site,
    sourceName: site.name,
    name: names[site.id] ?? displayName(site.name),
  };
}
