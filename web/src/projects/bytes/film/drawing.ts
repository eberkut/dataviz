import { escapeText } from "../../../lib/markup";
import type { Print } from "../types";
import {
  number,
  volume,
  shell,
  widthMm,
  type Comparison,
  type Tape,
} from "./model";

const white = "#eff5f0",
  cyan = "#66e6d9";
const marks = (count: number, draw: (index: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");

// A cutaway, not a packing model. Only the edge within the lens varies.
// Each minor division is 8 drawing units and represents half a micrometre.
export function cutaway(tape: Tape, index: number) {
  const prefix = "film-" + index;
  const ink = index === 0 ? white : cyan;
  const half = tape.thickness * 8;
  return `<svg viewBox="0 0 504 268" width="504" height="268" aria-hidden="true">
  <defs>
    <linearGradient id="${prefix}-metal" x2="95%" y2="35%">
      <stop stop-color="#32494e"/><stop offset=".28" stop-color="#bfccca"/>
      <stop offset=".6" stop-color="#50656e"/><stop offset=".89" stop-color="#b5cdcc"/><stop offset="1" stop-color="#4f6165"/>
    </linearGradient>
    <pattern id="${prefix}-coil" width="4" height="4" patternUnits="userSpaceOnUse">
      <path d="M0 0H4" stroke="#ae9787" stroke-width="1.5"/>
    </pattern>
    <pattern id="${prefix}-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(42)">
      <path d="M0 0V9" stroke="${ink}" stroke-width="1.5"/>
    </pattern>
    <clipPath id="${prefix}-glass"><circle cx="397" cy="134" r="95"/></clipPath>
  </defs>
  <g stroke-linejoin="round">
    <path d="M15 12H221L259 50V247L251 255H15L7 247V20Z" fill="#33464f" stroke="#93a6aa" stroke-width="2"/>
    <path d="M18 20H218L251 54V237H18Z" stroke="#19282d" fill="#102126" stroke-width="5"/>
    <path d="M8 96V20L16 13H150M9 200V245L17 254H95" stroke="${ink}" stroke-width="3" fill="none"/>
    <path d="M80 246H186" stroke="#102027" stroke-width="11" stroke-dasharray="7 5"/>
    ${[
      [31, 34],
      [211, 34],
      [31, 219],
      [234, 219],
    ]
      .map(
        ([x, y]) =>
          `<g transform="translate(${x} ${y})"><circle r="7" fill="url(#${prefix}-metal)" stroke="#081d20" stroke-width="2"/><path d="M-3 -3L3 3M3 -3L-3 3" stroke="#19282d" stroke-width="1.5"/></g>`,
      )
      .join("")}
    <g transform="translate(130 128)">
      <circle r="104" fill="#302b2b" stroke="#91a2a3" stroke-width="3"/>
      ${marks(32, (i) => `<circle r="${46 + i * 1.8}" fill="none" stroke="${i % 3 === 0 ? "#998579" : "#655650"}" stroke-width=".85"/>`)}
      <circle r="45" fill="url(#${prefix}-metal)" stroke="#c3d4d5"/>
      <circle r="36" fill="#19282e" stroke="#364850" stroke-width="7" stroke-dasharray="3 4.54"/>
      ${marks(6, (i) => `<path transform="rotate(${i * 60})" d="M-8 -31L-5 -14H5L8 -31Z" fill="url(#${prefix}-metal)"/>`)}
      <circle r="17" stroke="url(#${prefix}-metal)" stroke-width="7" fill="#122027"/>
      <circle r="9" stroke="#a1b3b0" fill="#223338"/>
    </g>
    <path d="M166 32Q199 43 219 76L244 112Q250 122 267 122H313V146H261Q240 146 228 126L197 82Q183 63 166 57Z" fill="#392f30" stroke="${ink}" stroke-width="1.5"/>
    <path d="M166 45Q194 56 210 82L236 120Q245 134 263 134H314" fill="none" stroke="url(#${prefix}-coil)" stroke-width="14"/>
    <path d="M264 124L340 49M264 144L340 219" stroke="${ink}" fill="none"/>
    <circle cx="264" cy="134" r="12" stroke="${ink}" stroke-width="2" fill="none"/>
    <circle cx="397" cy="134" r="100" stroke="url(#${prefix}-metal)" stroke-width="6" fill="#192a30"/>
    <g clip-path="url(#${prefix}-glass)">
      ${marks(23, (i) => `<path d="M302 ${46 + 8 * i}h190M${309 + i * 8} 39v190" stroke="#374950" stroke-width=".7"/>`)}
      <rect x="302" y="${134 - half}" width="190" height="${2 * half}" fill="url(#${prefix}-hatch)" stroke="${ink}" stroke-width="2"/>
      ${marks(17, (i) => `<path d="M330 ${70 + i * 8}h${i % 2 === 0 ? 15 : 7}" stroke="${white}"/>`)}
      ${[-1, 1].map((s) => `<g transform="translate(404 ${134 + s * half}) scale(1 ${s})"><path d="M0 0L-6 12H6Z" fill="${white}"/><path d="M0 12V56" stroke="${white}" stroke-width="2"/></g>`).join("")}
    </g>
  </g></svg>`;
}

export function print(c: Comparison): Print {
  const { first, second } = c;
  const pair = [first, second];
  const showTracks =
    first.length === second.length && first.tracks !== second.tracks;
  const text = (x: number, y: number, value: string, color = white) =>
    `<text x="${x}" y="${y}" fill="${color}" font-family="sans-serif" font-size="24">${escapeText(value)}</text>`;
  return {
    title: c.title,
    subtitle: c.summary,
    height: 575,
    graphic:
      pair
        .map((t, i) => {
          const ink = i === 0 ? white : cyan;
          return `<g transform="translate(${i * 565} 0)">
        ${text(8, 28, t.name + "  ·  " + number(t.gb / 1000) + " TB native", ink)}
        <g transform="translate(0 40)">${cutaway(t, i)}</g>
        ${text(8, 344, t.thickness.toFixed(1) + " µm thick  ·  " + number(t.tracks) + " tracks", ink)}
        ${text(8, 382, number(t.length) + " m  ·  ≈ " + number(volume(t)) + " cm³ of tape")}
        ${text(8, 420, t.rate + " MB/s specified")}
      </g>`;
        })
        .join("") +
      pair
        .map(
          (t, i) => `<g transform="translate(0 ${460 + i * 58})">
      ${text(8, 20, t.name + " · " + (showTracks ? number(t.tracks) + " tracks" : number(t.length) + " m"))}
      ${
        showTracks
          ? `<path d="M340 10h720" stroke="${i === 0 ? white : cyan}" stroke-width="32" pathLength="${t.tracks / 128}" stroke-dasharray="0.45 0.55"/>`
          : `<rect x="300" y="0" width="${(760 * t.length) / 1400}" height="22" fill="${i === 0 ? white : cyan}"/>`
      }
      </g>`,
        )
        .join(""),
    notes: [
      `Specified · ${shell} shell, ${widthMm} mm tape. Schematic reels. Lens ticks every 0.5 µm.`,
      ...(showTracks
        ? [
            "Equal widths show relative track density. Each stripe represents 128 tracks.",
          ]
        : []),
      "Calculated · Solid volume from nominal dimensions, excluding gaps between windings.",
      "Full read at continuous specified rates · " + c.read,
      ...(c.estimate ? ["Hypothetical · " + c.estimate] : []),
      "Sources · Fujifilm LTO media catalogue and IBM TS4300 recording formats.",
    ],
  };
}
