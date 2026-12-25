import { pairedWeeks } from "./paired";
import { imageUrl } from "../../lib/download";
import {
  credit,
  weekReference,
  descriptions,
  showKey,
  euro,
  formats,
  french,
  months,
  observations,
  packs,
  selected,
  signedGap,
  stats,
  summary,
  type Data,
  type State,
} from "./model";

const width = 1200;
const margin = 64;
const ink = "#153e30";
const red = "#ac361f";
const paper = "#faf6e9";

function svgElement<T extends keyof SVGElementTagNameMap>(
  tag: T,
  attributes: Record<string, string | number>,
  text?: string,
) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes))
    node.setAttribute(key, String(value));
  if (text) node.textContent = text;
  return node;
}

// A standalone image cannot inherit the page's styles or load its fonts.
// Keep all pattern references local, including when the page has a query string.
function calendar(wheel: SVGSVGElement, y: number) {
  const copy = wheel.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute("aria-describedby");
  copy.setAttribute("x", "160");
  copy.setAttribute("y", String(y));
  copy.setAttribute("width", "880");
  copy.setAttribute("height", "844");
  copy.prepend(
    svgElement(
      "style",
      {},
      `
    #wheel text {text-anchor:middle;dominant-baseline:central;font-size:15px;font-weight:bold}
    #wheel .month {font-size:14px;text-transform:uppercase}
    #wheel .month.active {fill:${red};font-size:17px}
    #wheel #count {font: bold 49px serif}
    path[data-date]:not(.active) {opacity:.55}
    path[data-date].active:not(.chosen,.future) {stroke:#153e30;stroke-width:.7}
    path.chosen {stroke:${ink};stroke-width:2;opacity:1}
    .lower {fill:#156044}
    .within {fill:#edb730;stroke:#80641b}
    .higher {fill:url(#stripes)}
    .excluded {fill:url(#dots)}
    .missing {fill:#e5e3d6}
    .future {fill:none;stroke:#687b68;stroke-dasharray:3 2}
  `,
    ),
  );
  return copy;
}

function card(wheel: SVGSVGElement, data: Data, state: State, digest: string) {
  const product = selected(data, state);
  const title = product.name + " · " + months[state.month - 1];
  const result = stats(data, state);
  const answer = summary(data, state);
  const context = [result.basis, result.exception].filter(Boolean).join(" ");
  const comparison = state.matched
    ? "Semaines communes aux deux formats"
    : state.product === "courgette"
      ? "Semaines propres à chaque format"
      : "Semaines comparables";
  const root = svgElement("svg", {
    width,
    lang: "fr",
    role: "img",
    fill: ink,
    "font-family": "sans-serif",
  });
  const description = svgElement(
    "desc",
    {},
    `${comparison}. ${answer} ${context} ${weekReference}`,
  );
  root.append(
    svgElement("title", {}, "À prix mûr · " + title),
    description,
    svgElement("rect", { width, height: "100%", fill: paper }),
  );
  const measure = document.createElement("canvas").getContext("2d")!;
  let y = 73;
  function text(x: number, label: string, size: number, style = {}) {
    root.append(
      svgElement("text", { x, y, "font-size": size, ...style }, label),
    );
  }
  function rule() {
    root.append(
      svgElement("path", {
        d: `M${margin} ${y}H${width - margin}`,
        stroke: ink,
        "stroke-width": 2,
      }),
    );
  }
  function paragraph(content: string, size: number, weight = 400) {
    measure.font = weight + " " + size + "px sans-serif";
    let line = "";
    // Keep an amount and its unit on the same line.
    for (const word of content.split(
      / (?!€\/kg|kg\b|semaines?\b|sur \d)(?<!sur )/,
    )) {
      if (
        measure.measureText(line + " " + word).width >
        width - 2 * margin - 32
      ) {
        y += size * 1.35;
        text(margin, line, size, { "font-weight": weight });
        line = "";
      }
      line = line ? line + " " + word : word;
    }
    y += size * 1.35;
    text(margin, line, size, { "font-weight": weight });
  }

  text(margin, "À prix mûr", 48, {
    "font-family": "serif",
    "font-weight": 700,
  });
  if (document.querySelector(".watermark"))
    text(width / 2, "DÉMONSTRATION", 23, {
      fill: red,
      "text-anchor": "middle",
      "font-weight": 700,
    });
  text(width - margin, "Supplément accepté · " + euro(state.premium), 26, {
    fill: red,
    "text-anchor": "end",
    "font-weight": 700,
  });
  y += 24;
  rule();
  y += 68;
  measure.font = "bold 48px serif";
  const scale = Math.min(
    1,
    (width - 2 * margin - 32) / measure.measureText(title).width,
  );
  text(margin, title, 48 * scale, {
    "font-family": "serif",
    "font-weight": 700,
  });
  y += 12;
  paragraph(answer, 30, 700);
  y += 5;
  paragraph(context, 26);
  if (state.matched && result.total) {
    y += 14;
    paragraph("Une colonne par semaine commune · en vert, dans le budget", 25);
    const pair = pairedWeeks(data, state);
    const column = pair.common.findIndex((w) => w.date === state.thursday);
    const { rows, joined, both } = pair.withinBudget(state.premium);
    const overlap = `Les deux formats dans le budget · ${both}/${joined.length}`;
    description.append(" " + overlap + ".");
    const step = Math.min(50, 795 / joined.length);
    for (const { label, marks, count } of rows) {
      y += 48;
      text(margin, label, 29, { "font-weight": 700 });
      marks.forEach((met, i) =>
        root.append(
          svgElement("rect", {
            x: margin + 125 + i * step,
            y: y - 25,
            width: step - 5,
            height: 28,
            rx: 14,
            stroke: met ? "#156044" : ink,
            "stroke-width": 2,
            fill: met ? "#156044" : paper,
          }),
        ),
      );
      text(width - margin, count + "/" + marks.length, 29, {
        "text-anchor": "end",
        "font-weight": 700,
      });
    }
    joined.forEach((met, i) => {
      if (!met) return;
      const x = margin + 125 + i * step;
      root.append(
        svgElement("rect", {
          x: x - 1,
          y: y - 59,
          width: step - 3,
          height: 48,
          fill: "#156044",
        }),
        svgElement("circle", {
          cx: x + (step - 5) / 2,
          cy: y - 35,
          r: 5,
          fill: "#e2eb8b",
        }),
      );
    });
    if (column >= 0)
      root.append(
        svgElement("rect", {
          x: margin + 122 + column * step,
          y: y - 76,
          width: step + 1,
          height: 82,
          rx: 12,
          stroke: ink,
          "stroke-width": 2,
          fill: "none",
        }),
      );
    y += 12;
    paragraph(overlap, 27, 700);
  }
  y += 25;
  const chart = calendar(wheel, y);
  if (!state.thursday)
    chart.querySelector(".chosen")?.classList.remove("chosen");
  root.append(chart);
  y += 880;
  const start = data.weeks[0]!;
  const end = data.weeks.at(-1)!;
  text(
    width / 2,
    `${comparison} · Une case par semaine · ${start.slice(0, 4)} au centre, ${end.slice(0, 4)} au bord`,
    23,
    { "text-anchor": "middle" },
  );
  y += 22;
  Object.entries(descriptions)
    .filter(([key]) => showKey(key, state))
    .forEach(([status, label], i) => {
      if (i % 2 === 0) y += 50;
      const x = margin + (i % 2) * 550;
      root.append(
        svgElement("rect", {
          x,
          y: y - 24,
          width: 30,
          height: 30,
          rx: 4,
          class: status,
          stroke: "#52624b",
        }),
      );
      text(x + 45, label, 25);
    });
  y += 40;
  rule();
  const index = result.rows.findIndex((week) => week.date === state.thursday);
  const row = result.rows[index];
  if (row) {
    const heading =
      "Semaine du " +
      french(row.date) +
      " · " +
      product.name +
      " · " +
      descriptions[row.status];
    y += 10;
    paragraph(heading, 27, 700);
    description.append(" " + heading + ".");
    const right = { "text-anchor": "end" };
    y += 48;
    text(margin, "Prix TTC", 24);
    text(550, "France", 24, right);
    text(805, "Hors France", 24, right);
    text(width - margin, "France − hors France", 24, right);
    const price = (value: number | null) =>
      value === null ? "prix absent" : euro(value);
    for (const pack of state.matched ? packs : [state.pack]) {
      const active = pack === state.pack;
      const values = active
        ? row
        : observations(data, { ...state, pack }, state.month)[index]!;
      const label = state.product === "courgette" ? formats[pack] : "Au kilo";
      const gap = signedGap(values.gap);
      y += 50;
      const style = { "font-weight": active ? 700 : 400 };
      text(margin, label, 28, style);
      text(550, price(values.fr), 28, { ...right, ...style });
      text(805, price(values.foreign), 28, { ...right, ...style });
      text(width - margin, gap, 28, { ...right, ...style });
      description.append(
        ` ${label}. France ${price(values.fr)}, hors France ${price(values.foreign)}, écart ${gap}.`,
      );
    }
    y += 35;
    rule();
  }
  y += 10;
  paragraph(
    "Prix moyens TTC au kilo en grandes et moyennes surfaces · France et autres origines",
    23,
  );
  paragraph(weekReference, 23);
  paragraph(
    `${credit} · M${product.market} · Du ${french(start)} au ${french(end)}`,
    23,
  );
  paragraph(
    `Extraction du ${french(data.retrieved)} · Calculs dataviz · ${data.edition} (${digest.slice(0, 12)})`,
    23,
  );
  const height = Math.ceil(y + 50);
  root.setAttribute("height", String(height));
  root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  return root;
}

export async function chartUrl(
  wheel: SVGSVGElement,
  data: Data,
  state: State,
  digest: string,
  format: "png" | "svg",
) {
  const svg = card(wheel, data, state, digest);
  return imageUrl(new XMLSerializer().serializeToString(svg), format);
}
