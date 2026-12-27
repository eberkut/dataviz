import type { Profile } from "./model";

// Parallel banks preserve a constant thickness at each end of the fork.
export function stream(litres: number) {
  const fork = 79 + (litres * 112) / 100;
  function branch(start: number, end: number, mid: number, fill: string) {
    const thickness = end - start;
    if (!thickness) return "";
    const outlet = mid - thickness / 2;
    const curve = (a: number, b: number) =>
      `M236 ${a}C385 ${a} 377 ${b} 527 ${b}H600`;
    const lines = Array.from({ length: Math.floor(thickness / 5) }, (_, i) => {
      const offset = 2.5 + i * 5;
      return curve(start + offset, outlet + offset);
    });
    return `<path fill="${fill}" d="${curve(start, outlet)}v${thickness}H527C377 ${outlet + thickness} 385 ${end} 236 ${end}Z"/>
    <path d="${lines.join("")}" stroke="white" opacity=".34" fill="none"/>`;
  }
  const waves = Array.from(
    { length: 14 },
    (_, i) => `M0 ${83 + 8 * i}q10 -6 20 0${"t20 0".repeat(10)}t16 0`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 270" aria-hidden="true">
  <circle cx="270" cy="135" r="127" fill="none" stroke="#799eb5" stroke-dasharray="2 6"/>
  <path fill="#176798" d="M0 79H236V191H0Z"/>
  <path fill="none" d="${waves.join("")}" stroke="#90d5eb" opacity=".48"/>
  <path d="M72 135h90m-17 -14 17 14-17 14" stroke="white" stroke-width="5" fill="none"/>
  ${branch(79, fork, 60, "#343d91")}${branch(fork, 191, 210, "#80c6dc")}
  <g fill="#164966">${[20, 42, 87, 135, 150].map((x, i) => `<path transform="translate(${x} 79) scale(${[0.56, 0.95, 0.73, 1, 0.6][i]})" d="M0 0Q-4 -46 -22 -55Q-8 -40 -6 0H7Q11 -34 26 -41Q12 -38 4 -14Q1 -53 10 -71Q-3 -55 0 0"/>`).join("")}</g>
  <path d="M60 79Q65 56 60 41m52 38q3 -37 -8 -57M186 39q10 -3 15 6q6 -9 16 -9m-3 -13q8 -1 11 5q5 -7 12 -7" stroke="#164966" fill="none" stroke-width="2"/>
  <path d="M60 41l-2 -12m46 -7 -3 -12" stroke="#164966" stroke-linecap="round" stroke-width="6"/></svg>`;
}

export function ceiling(profiles: Profile[]) {
  const max = Math.max(
    ...profiles.flatMap((p) =>
      p.months.flatMap((m) => [
        m.withdrawalShare ?? 0,
        m.consumptionShare ?? 0,
      ]),
    ),
  );
  return Math.max(10, Math.ceil(max / 10) * 10);
}

export function season(profile: Profile, month: number, maximum: number) {
  const x = (month - 0.5) * 50;
  function trace(key: "withdrawalShare" | "consumptionShare", color: string) {
    const points = profile.months.map((row, i) => [
      25 + i * 50,
      230 - (220 * (row[key] ?? 0)) / maximum,
    ]);
    if (profile.months[0][key] === null) return "";
    const solid = key === "consumptionShare";
    const path = "M" + points.join("L");
    return `<g stroke="${color}" stroke-width="4" fill="none">
      ${solid ? `<path d="${path}V230H25Z" fill="${color}" opacity=".09" stroke="none"/>` : ""}
      <path d="${path}" ${solid ? "" : 'stroke-dasharray="10 6"'}/>
      <circle cx="${x}" cy="${points[month - 1][1]}" r="${solid ? 6 : 10}" fill="${solid ? color : "none"}"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 240" aria-hidden="true">
    <path d="M0 10H600M0 120H600M0 230H600" stroke="#b9d2df" fill="none"/>
    <path d="M${x} 0v240" stroke="#102e48" stroke-dasharray="3 5" stroke-width="2"/>
    ${trace("withdrawalShare", "#176798")}${trace("consumptionShare", "#343d91")}</svg>`;
}
