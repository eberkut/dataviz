import { imageUrl, shareView } from "../../lib/download";

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

export function sensitivity(): typeof import("../../../.prepared/waiting.supplement.json") {
  return JSON.parse(get("snapshot").dataset.supplement!);
}

function edition() {
  return get("view-tools").dataset.edition!;
}

export function pageParams() {
  const params = new URLSearchParams(location.search);
  const mismatch = params.has("edition") && params.get("edition") !== edition();
  get("old-edition").hidden = !mismatch;
  return mismatch ? new URLSearchParams() : params;
}

export function pageUrl(params: Record<string, string>) {
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams({
    ...params,
    edition: edition(),
  }).toString();
  return url.href;
}

export function frame(
  title: string,
  edition: string,
  content: string,
  height: number,
) {
  const h = height + 180;
  const heading = title.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${h}" viewBox="0 0 1200 ${h}" fill="#1b2546" font-family="Arial,sans-serif">
  <title>${heading} · ${edition}</title>
  <rect width="1200" height="${h}" fill="#faf8f1"/>
  <text x="44" y="58" font-size="38" font-weight="bold">${heading}</text>
  <text x="1156" y="56" text-anchor="end" font-family="monospace" font-size="22">${edition}</text>
  <path d="M44 86H1156 M44 ${h - 74}H1156" stroke="#1b2546"/>
  <g transform="translate(0 100)">${content}</g>
  <text x="44" y="${h - 32}" font-size="21">Terminal-Bench 2.0 · Yoonho Lee · Independent analysis · eberkut.github.io/dataviz</text>
  </svg>`;
}

export function bindTools(viewUrl: () => string, chart: () => string) {
  const tools = get("view-tools");
  const download = get<HTMLAnchorElement>("view-download");
  const notice = get("view-notice");
  const manual = get<HTMLInputElement>("view-link");
  let generation = 0;
  function clear() {
    generation++;
    download.hidden = true;
    manual.hidden = true;
    notice.textContent = "";
  }
  window.addEventListener("popstate", clear);
  get("view-share").onclick = async () => {
    clear();
    const id = generation;
    const url = viewUrl();
    try {
      if ((await shareView(url)) && generation === id)
        notice.textContent = "Link copied.";
    } catch (error) {
      if (
        generation !== id ||
        (error instanceof Error && error.name === "AbortError")
      )
        return;
      manual.value = url;
      manual.hidden = false;
      manual.select();
      notice.textContent = "Copy this link to share your view.";
    }
  };
  for (const format of ["png", "svg"] as const) {
    get("view-" + format).onclick = async () => {
      clear();
      const id = generation;
      try {
        const svg = chart();
        const url = await imageUrl(svg, format);
        if (id !== generation) return;
        download.download =
          location.pathname.split("/").at(-2) + "-" + edition() + "." + format;
        download.href = url;
        download.textContent = "Download " + format.toUpperCase() + " again";
        download.hidden = false;
        download.click();
      } catch {
        if (id === generation)
          notice.textContent =
            format === "png"
              ? "Couldn’t save the PNG. Try Save SVG instead."
              : "Couldn’t save the SVG. The numbers are available on this page.";
      }
    };
  }
  tools.hidden = false;
  get("view-start").hidden = true;
  get("view-number").hidden = false;
  get("view-static").hidden = true;
  return () => {
    clear();
    get("old-edition").hidden = true;
  };
}
