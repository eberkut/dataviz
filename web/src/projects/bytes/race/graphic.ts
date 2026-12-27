import { escapeText } from "../../../lib/markup";
import type { Print } from "../types";
import { delivered, describe, number, size, time, type Result } from "./model";

const ink = "#eff5f0",
  cyan = "#66e6d9",
  amber = "#ffb656",
  muted = "#abc0c4",
  dark = "#11181c";
function repeat(n: number, f: (i: number) => string) {
  return Array.from({ length: n }, (_, i) => f(i)).join("");
}

// The supply reel sits inside the cartridge. A second reel in the drive
// takes up the tape after it crosses the read head.
export function mechanism(tape: boolean) {
  const color = tape ? cyan : ink;
  function ring(x: number, y: number, r: number, fill = "none") {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  }
  function hub(x: number, y: number) {
    return (
      ring(x, y, 17, dark) +
      ring(x, y, 13) +
      ring(x, y, 6, color) +
      repeat(6, (i) =>
        ring(
          x + 10 * Math.cos((i * Math.PI) / 3),
          y + 10 * Math.sin((i * Math.PI) / 3),
          1.3,
          color,
        ),
      )
    );
  }
  function spool(x: number, y: number, r: number) {
    return (
      ring(x, y, 51, dark) +
      ring(x, y, 48) +
      ring(x, y, r, color) +
      `<g stroke="${dark}">${repeat(Math.floor((r - 18) / 3), (i) => ring(x, y, r - 2 - i * 3))}</g>` +
      hub(x, y)
    );
  }
  return `<svg viewBox="0 0 310 160" aria-hidden="true" fill="none" stroke="${color}" stroke-linejoin="round">
 <path d="M0 76H310M155 0V160" stroke-dasharray="7 3 2 3" opacity=".3"/>
 <rect x="14" y="6" width="282" height="140" rx="10" fill="#19282d" stroke-width="2"/>
 <rect x="18" y="10" width="274" height="132" rx="8"/>
 ${[25, 285].map((x) => ring(x, 17, 2, color) + ring(x, 135, 2, color)).join("")}
 ${
   tape
     ? `<path d="M33 16H141L151 26V126H33Z" stroke-width="2"/>
 ${spool(92, 70, 44)}${spool(220, 70, 30)}
 <path d="M48 75L59 125Q60 133 69 133H243Q253 133 252 123L250 70" stroke-width="3"/>
 ${[67, 126, 180, 244].map((x) => ring(x, 126, 6, dark) + ring(x, 126, 3, color)).join("")}
 <path d="M137 132V123L144 115H165L173 123V132Z" fill="${dark}" stroke-width="2"/>
 <path d="M146 124H164M146 127H164M146 130H164" />
 ${repeat(15, (i) => `<path d="M${39 + 3 * i} 20V25"/>`)}`
     : `${ring(102, 76, 62, dark)}<g opacity=".6">${repeat(14, (i) => ring(102, 76, 59 - i * 3))}</g>
 <path d="M102 76L47 50A60 60 0 0 1 77 22ZM102 76L157 102A60 60 0 0 1 127 130Z" opacity=".17" fill="${ink}"/>
 ${hub(102, 76)}
 <path d="M211 69L244 25Q293 70 258 115L215 93Z" stroke-width="2"/>
 <path d="M223 72L246 39Q277 69 254 105L223 88Z" fill="${ink}"/>
 <path d="M142 42L218 64Q237 76 220 91Q213 97 202 90L138 49Z" fill="${dark}" stroke-width="2"/>
 <path d="M155 50L194 62L188 69Z"/>
 <path d="M138 45L149 51" stroke-width="6"/>
 ${hub(212, 78)}<path d="M211 95V106H182V134H227V112H240V100"/>
 ${repeat(12, (i) => `<path d="M${187 + i * 3} 123V134"/>`)}`
 }
 <path d="M135 143H175V150H135Z" fill="${dark}"/>
 ${repeat(11, (i) => `<path d="M${140 + 3 * i} 144V149"/>`)}
 <path d="M155 151V160" stroke-width="13"/></svg>`;
}

const label = (
  x: number,
  y: number,
  s: string,
  fill = muted,
  anchor = "middle",
  font = 12,
) =>
  `<text x="${x}" y="${y}" font-family="monospace" font-size="${font}" text-anchor="${anchor}" fill="${fill}">${escapeText(s)}</text>`;
const line = (path: string, color: string, width = 1, dash = "none") =>
  `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash}"/>`;

// Keep the vertical scale fixed during a drag. On release both axes refit.
export function chart(
  r: Result,
  width: number,
  base = r.state.mb,
  elapsed = r.last,
) {
  const phone = width < 530;
  const bottom = phone ? 200 : 308,
    left = phone ? 49 : 66,
    right = width - 16,
    top = phone ? 48 : 57;
  const span = Math.max(elapsed, r.last) * 1.04;
  const x = (s: number) => left + (s / span) * (right - left);
  const y = (mb: number) => bottom - (mb / base) * (bottom - top);
  const target = y(r.state.mb);
  const step = span > 100000 ? 1000 : 1;
  const tickCount = phone ? 3 : 6;
  const threshold = r.crossing;
  const horizontal = repeat(tickCount + 1, (i) => {
    const s = (span * i) / tickCount;
    return (
      line(`M${x(s)} 20V${bottom}`, "#324247") +
      label(
        x(s),
        bottom + 21,
        number(s / step, span < 20 ? 2 : span < 100 ? 1 : 0),
        muted,
        i === tickCount ? "end" : "middle",
      )
    );
  });
  const vertical = repeat(4, (i) => {
    const amount = (base * i) / 4;
    return (
      line(`M${left} ${y(amount)}H${right}`, "#324247") +
      label(
        left - 8,
        y(amount) + 4,
        number(amount / 1000, base < 10000 ? 2 : 1),
        muted,
        "end",
      )
    );
  });
  const [h, t] = r.rows;
  const mark = (px: number, py: number, color: string) =>
    `<circle cx="${px}" cy="${py}" r="5" stroke="${dark}" stroke-width="2" fill="${color}"/>`;
  const traces = [t, h]
    .map((row) => {
      const tape = row === t;
      const fx = x(row.finish);
      return (
        line(
          `M${x(row.wait)} ${bottom}L${fx} ${target}`,
          tape ? cyan : ink,
          3,
          tape ? "none" : "8 5",
        ) +
        (tape
          ? mark(fx, target, cyan)
          : `<rect x="${fx - 4}" y="${target - 4}" width="8" height="8" fill="${ink}" stroke="${dark}"/>`)
      );
    })
    .join("");
  const waiting = x(Math.max(h.wait, t.wait)) - left;
  const wait = repeat(Math.floor(waiting / 6), (i) =>
    line(`M${left + i * 6} ${bottom + 4}l4 -8`, amber, 1.5),
  );
  const progress = r.rows
    .filter((row) => row.sent < r.state.mb)
    .map((row) => mark(x(r.now), y(row.sent), amber))
    .join("");
  let crossing = "";
  if (threshold && threshold.mb < r.state.mb) {
    const cx = x(threshold.seconds),
      cy = y(threshold.mb);
    // Reserve room for the file badge and the text ascent. Keep the point
    // when the callout would overlap the badge or either axis.
    if (cy > target + 10 && cy < bottom - 8)
      crossing = `<circle cx="${cx}" cy="${cy}" r="6" stroke="${ink}" stroke-width="2" fill="${dark}"/>`;
    if (cy > target + 45 && cy < bottom - 24 && cx > left + 110) {
      crossing +=
        line(`M${cx - 5} ${cy - 5}l-12 -12h-15`, ink) +
        label(cx - 36, cy - 19, size(threshold.mb), ink, "end") +
        label(cx - 36, cy - 4, time(threshold.seconds), muted, "end");
    }
  }
  const badge =
    x(r.first) - left < 118 ? (x(r.first) + x(r.last) - 112) / 2 : left - 3;
  const graphic =
    horizontal +
    vertical +
    label(left - 8, 20, "GB", ink, "end") +
    label(
      (left + right) / 2,
      bottom + 42,
      step === 1 ? "Elapsed seconds" : "Thousands of seconds",
    ) +
    line(`M${left} ${target}H${right}`, ink, 1, "2 3") +
    wait +
    line(`M${x(r.now)} 20V${bottom}`, amber, 1.25, "4 4") +
    traces +
    progress +
    crossing +
    `<g data-target=""><rect x="0" y="${target - 21}" width="${width}" height="42" fill="transparent"/>
  <rect x="${badge}" y="${target - 14}" width="112" height="28" fill="${ink}" rx="4"/>
  ${label(badge + 56, target + 4, "↕ " + size(r.state.mb), dark)}</g>`;
  return { graphic, height: bottom + 48, scale: bottom - top };
}

export function printRace(r: Result): Print {
  const { title, reason, crossing, speed } = describe(r);
  const { mb, mbps, disk, cartridge, tape } = r.state;
  const plot = chart(r, 730);
  const rows = r.rows
    .map(({ name, wait, finish, sent, limit, speed }, i) => {
      const y = 49 + i * 165,
        color = i ? cyan : ink;
      return (
        label(16, y, name + "  " + time(finish, r.near), color, "start", 21) +
        label(
          16,
          y + 29,
          `${wait} s wait · ${number(speed, 3)} MB/s`,
          ink,
          "start",
          16,
        ) +
        label(16, y + 54, limit + " limit", muted, "start", 16) +
        `<rect x="16" y="${y + 73}" width="290" height="10" fill="#34474d"/>
     <rect x="16" y="${y + 73}" width="${(290 * sent) / mb}" height="10" fill="${color}"/>` +
        label(16, y + 108, delivered(sent, mb) + " delivered", ink, "start", 16)
      );
    })
    .join("");
  return {
    title,
    subtitle: reason,
    height: 420,
    graphic:
      rows +
      `<g transform="translate(340 0)">${plot.graphic}</g>` +
      label(
        16,
        398,
        "Simulated clock · " + time(r.now, r.near),
        amber,
        "start",
        17,
      ),
    notes: [
      "When does tape beat a hard drive?",
      `${size(mb)} · ${mbps === "uncapped" ? "Uncapped link" : number(mbps) + " Mbps"} · Exos M ${disk} · LTO-10 ${cartridge.slice(-2).toUpperCase()} ${tape.replace("-", " + ")}`,
      crossing,
      speed,
      "Calculated at sustained rated speeds on separate identical links. Disk at outer diameter. Fixed waits, no overhead. Sources include Seagate and IBM.",
    ],
  };
}
