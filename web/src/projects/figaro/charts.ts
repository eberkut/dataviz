import { escapeText } from "../../lib/markup";
import {
  trace,
  contribution,
  traceScale,
  country,
  money,
  type Row,
  type Selection,
} from "./model";
import { cuts, labels, parts, type State } from "./state";

export const colors = {
  direct: "#fc917f",
  home: "#edc463",
  eu: "#64d6b8",
  away: "#bd9ce9",
};
const plum = "#281b35";
const ivory = "#fff1df";

// Angles start at twelve o’clock and increase clockwise. All rim segments
// span less than half a turn, including the transparent pointer targets.
function point(radius: number, angle: number) {
  return [
    (340 + radius * Math.sin(angle)).toFixed(3),
    (340 - radius * Math.cos(angle)).toFixed(3),
  ].join(" ");
}

function arc(radius: number, from: number, to: number) {
  return `A${radius} ${radius} 0 0 ${Number(to > from)} ${point(radius, to)}`;
}

function band(
  inner: number,
  outer: number,
  a: number,
  b: number,
  fill: string,
) {
  return `<path fill="${fill}" d="M${point(inner, a)}${arc(inner, a, b)}L${point(outer, b)}${arc(outer, b, a)}Z"/>`;
}

function mark(
  key: "producer" | "origin",
  value: string,
  title: string,
  body: string,
) {
  return `<g data-${key}="${value}"><title>${escapeText(title)}</title>${body}</g>`;
}

function codeLabel(code: string, angle: number, selected: boolean) {
  const accent = selected
    ? `fill="${colors.home}" font-weight="bold" text-decoration="underline"`
    : "";
  return (
    `<text transform="translate(${point(308, angle)})" y="7" ${accent}>${code}</text>` +
    (selected
      ? `<circle transform="translate(${point(331, angle)})" r="4"/>`
      : "")
  );
}

const extent = 103; // Largest value-added total in this edition, rounded up.
export const span = 2 * extent;

function alphabetical(a: Row, b: Row) {
  return country(a.code).localeCompare(country(b.code), "en");
}

export function fold({ rows, state: { cut, order, part } }: Selection) {
  // The cut moves each strip under the seam, independently of both sorts.
  function compare(a: Row, b: Row) {
    if (order === "country") return alphabetical(a, b);
    const difference =
      order === "abroad"
        ? b.eu + b.away - (a.eu + a.away)
        : b[order] - a[order];
    return difference || a.code.localeCompare(b.code, "en");
  }
  return rows.toSorted(compare).map((row) => {
    const inside = row[cut];
    return {
      row,
      inside,
      amount: row[part || cut],
      start: ((extent - inside) / span) * 100,
    };
  });
}

function foldedChart(selection: Selection) {
  const { cut, part, producer, pin } = selection.state;
  const seam = 367;
  const unit = 2.2;
  const ticks = [-100, -50, 0, 50, 100];
  const ruler = ticks
    .map((value) => {
      const x = seam + value * unit;
      return `<text x="${x}" y="41" text-anchor="middle" fill="${value === 0 ? colors.home : ivory}">€${Math.abs(value)}</text>
      <path d="M${x} 55v621" stroke="${ivory}" opacity=".28" stroke-dasharray="15 8"/>`;
    })
    .join("");
  const strips = fold(selection)
    .map(({ row, amount, start }, index) => {
      const selected = row.code === producer;
      const pinned = row.code === pin;
      const ink = selected ? colors.home : ivory;
      const frame =
        selected || pinned
          ? `<rect x="1" y="-11" width="678" height="22" fill="${ink}" fill-opacity=".09" stroke="${ink}" stroke-dasharray="${pinned ? "4 3" : "none"}"/>`
          : "";
      const origin = seam + ((start / 100) * span - extent) * unit;
      let x = origin;
      const bands = parts
        .map((key) => {
          const width = row[key] * unit;
          const segment = `<rect x="${x}" y="-7.5" width="${width}" height="15" fill="${colors[key]}" opacity="${part && part !== key ? 0.23 : 1}"><title>${labels[key]} · ${money(row[key])}</title></rect>`;
          x += width;
          return segment;
        })
        .join("");
      return `<g transform="translate(0 ${62.5 + index * 23})" fill="${ink}" font-weight="${selected || pinned ? "bold" : "normal"}">
      ${frame}<text x="8" y="5">${country(row.code)}${row.outputBn < 5 ? " *" : ""}</text>
      ${bands}<path d="M${origin} -5H${x}M${origin} 5H${x}" stroke="${plum}" opacity=".18" stroke-dasharray="2 2"/>
      <text x="672" y="5" text-anchor="end" font-family="monospace">${money(amount)}</text>
    </g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Value added per €100 of final demand" viewBox="0 0 680 680" fill="${ivory}" font-family="Arial,sans-serif" font-size="16">
    <g font-size="14"><text x="8" y="18">Producer</text><text x="147" y="18">← ${cuts[cut]}</text>
      <text x="587" y="18" text-anchor="end">Suppliers beyond →</text><text x="672" y="18" text-anchor="end">${part ? "Highlight" : "Left"}</text>
      ${ruler}</g>${strips}
    <path d="M${seam} 47v629" stroke="${ivory}" stroke-width="2"/>
  </svg>`;
}

function connections(rows: Row[], { producer, origin }: State) {
  const factor = traceScale(rows, origin);
  const links = origin
    ? trace(rows, origin).map(({ code: from, amount, tied }) => ({
        from,
        code: origin,
        amount,
        tied,
        selected: from === producer,
      }))
    : rows.flatMap((row) => {
        const selected = row.code === producer;
        return row.foreign
          .filter((entry) => entry.rank <= (selected ? 5 : 1))
          .map((entry) => ({ ...entry, from: row.code, selected }));
      });
  const codes = rows.map((row) => row.code);
  const used = new Set(links.map((link) => link.code));
  const leaders = rows.map((row) => row.foreign[0].code);
  const extra = [...new Set([...used, ...leaders])]
    .filter((code) => !codes.includes(code))
    .sort();
  // Fixed EU positions allow comparisons as the number of named foreign
  // origins changes. Give the open sector to the non-EU origins in view.
  const slots = 6;
  const step = (2 * Math.PI) / (codes.length + slots);
  const extraStep = (slots + 1) / (extra.length + 1);
  const angle = (code: string) =>
    codes.includes(code)
      ? codes.indexOf(code) * step
      : (codes.length - 1 + (extra.indexOf(code) + 1) * extraStep) * step;
  const paint = (code: string) =>
    codes.includes(code) ? colors.eu : colors.away;
  const lines = links
    .sort(
      (a, b) => Number(a.selected) - Number(b.selected) || a.amount - b.amount,
    )
    .map(({ from, code, amount, selected, tied }) => {
      const a = angle(from);
      const b = angle(code);
      const opacity = selected ? 0.95 : producer && !origin ? 0.065 : 0.56;
      return mark(
        "producer",
        from,
        `${country(from)} · ${country(code)} contributes ${contribution(amount, true)}${tied ? " (tie)" : ""}`,
        `<path class="silk" d="M${point(254, a)}C${point(72, a)} ${point(72, b)} ${point(278, b)}" fill="none" stroke="${paint(code)}" stroke-width="${amount * 1.35 * factor}" opacity="${opacity}"/>`,
      );
    })
    .join("");

  const nodes = [...codes, ...extra]
    .map((code) => {
      const a = angle(code);
      const eu = codes.includes(code);
      const label = codeLabel(code, a, code === producer || code === origin);
      // Split the space between dots at the midpoint. The label belongs
      // to the producer on the EU arc and to the contributor elsewhere.
      const hit = (inner: number, outer: number) =>
        band(inner, outer, a - 0.09, a + 0.09, "transparent");
      const inner = eu
        ? mark(
            "producer",
            code,
            `Producer · ${country(code)}`,
            hit(234, 266) +
              hit(290, 337) +
              label +
              `<g transform="translate(${point(254, a)})"><circle r="7" fill="${colors.direct}" stroke="${plum}" stroke-width="2"/></g>`,
          )
        : "";
      const dot = used.has(code)
        ? `r="10" fill="${paint(code)}" stroke="${plum}"`
        : `r="4" fill="${plum}" stroke="${ivory}"`;
      const outer = mark(
        "origin",
        code,
        `Follow ${country(code)} as a contributor`,
        hit(266, eu ? 290 : 337) +
          (eu ? "" : label) +
          `<g transform="translate(${point(278, a)})"><circle ${dot} stroke-width="2"/></g>`,
      );
      return inner + outer;
    })
    .join("");
  const end = step * (codes.length - 1) + 0.07;
  return (
    `<path fill="none" stroke="${colors.direct}" d="M${point(254, -0.07)}A254 254 0 1 1 ${point(254, end)}"/>
    <circle cx="340" cy="340" r="278" fill="none" stroke="${ivory}" stroke-width=".8"/>` +
    lines +
    nodes
  );
}

export function graphic(selection: Selection) {
  if (selection.state.view === "fold") return foldedChart(selection);
  const rows = selection.rows.toSorted(alphabetical);
  const title = "Value added by named foreign contributors";
  return `<svg xmlns="http://www.w3.org/2000/svg" class="wheel" role="img" aria-label="${title} per €100 of final demand" viewBox="0 0 680 680" fill="${ivory}" font-family="monospace" font-size="20" text-anchor="middle">${connections(rows, selection.state)}</svg>`;
}
