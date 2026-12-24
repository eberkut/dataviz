import { it, expect } from "vitest";
import fixture from "../../../../tests/fixtures/weather/manifest.json";
import { displaySite } from "./names";
it.each([
  ["36136001", "MURS", "Murs (Indre)"],
  ["84085004", "MURS", "Murs (Vaucluse)"],
  ["00000000", "SAINT-PIERRE-DE-RIVIÈRE", "Saint-Pierre-de-Rivière"],
  ["00000000", "LE CHÂTEAU-D’OLÉRON (CHATEAU D'OLERON)", "Le Château-d’Oléron"],
  ["00000000", "BOURG (BOURG_SAPC)", "Bourg"],
  ["00000000", "BOURG (LE PONT)", "Bourg (Le Pont)"],
  ["00000000", "LE BOURG (LE BOURG)", "Le Bourg"],
])(
  "keeps the original station name searchable for %s %s",
  (id, name, label) => {
    const site = displaySite({ ...fixture.sites[0], id, name });
    expect(site.name).toBe(label);
    expect(site.sourceName).toBe(name);
  },
);
