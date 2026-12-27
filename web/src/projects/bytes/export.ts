import { escapeText } from "../../lib/markup";
import type { Print } from "./types";

function wrap(text: string, width: number) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const line = lines.at(-1)!;
    if (line && line.length + word.length >= width) lines.push(word);
    else lines[lines.length - 1] = line ? line + " " + word : word;
  }
  return lines;
}

export function compose(print: Print, edition: string, url: string) {
  const heading = wrap(print.title, 48);
  const subtitle = wrap(print.subtitle, 76);
  const top = 98 + heading.length * 48 + subtitle.length * 31;
  const notes = print.notes.flatMap((note) => wrap(note, 88));
  const bottom = top + print.height + 48;
  const address = url.match(/.{1,104}/g)!;
  const height = bottom + notes.length * 28 + 66 + address.length * 21;
  const text = (line: string, y: number, size: number) =>
    `<text x="60" y="${y}" font-size="${size}">${escapeText(line)}</text>`;
  const link = escapeText(url);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}" font-family="Arial,sans-serif" fill="#eff5f0">
 <title>${escapeText(print.title)}</title><desc>${link}</desc>
 <rect width="1200" height="${height}" fill="#11181c"/>
 <g fill="#66e6d9">${text("THE LAST BYTE    /    " + edition, 48, 20)}</g>
 <g font-weight="bold">${heading.map((s, i) => text(s, 104 + i * 48, 41)).join("")}</g>
 ${subtitle.map((s, i) => text(s, 99 + heading.length * 48 + i * 31, 24)).join("")}
 <g transform="translate(60 ${top})">${print.graphic}</g>
 <g fill="#c6d6d8">${notes.map((s, i) => text(s, bottom + i * 28, 20)).join("")}</g>
 <a href="${link}" fill="#66e6d9" font-family="monospace">${address.map((part, i) => text(part, height - 36 - (address.length - 1 - i) * 21, 16)).join("")}</a></svg>`;
}
