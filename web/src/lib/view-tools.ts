import { imageUrl, shareView } from "./download";

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

interface FrenchTools {
  filename: () => string;
  png: HTMLElement;
  notice: HTMLElement;
  failure: string;
}

export function bindViewTools(
  viewUrl: () => string,
  chart: () => string | undefined,
  french?: FrenchTools,
) {
  const prefix = french ? "" : "view-";
  const download = get<HTMLAnchorElement>(prefix + "download");
  const notice = french?.notice ?? get("view-notice");
  const manual = get<HTMLInputElement>(prefix + "link");
  const fallback = manual.closest("label") ?? manual;
  const filename =
    french?.filename ??
    (() =>
      location.pathname.split("/").at(-2) +
      "-" +
      get("view-tools").dataset.edition!);

  let generation = 0;
  function clear() {
    generation++;
    download.hidden = true;
    download.removeAttribute("href");
    fallback.hidden = true;
    notice.textContent = "";
  }
  window.addEventListener("popstate", clear);
  get(prefix + "share").onclick = async () => {
    clear();
    const id = generation;
    const url = viewUrl();
    try {
      if ((await shareView(url)) && generation === id)
        notice.textContent = french ? "Lien copié." : "Link copied.";
    } catch (error) {
      if (
        generation !== id ||
        (error instanceof Error && error.name === "AbortError")
      )
        return;
      manual.value = url;
      fallback.hidden = false;
      manual.select();
      if (!french) notice.textContent = "Copy this link to share your view.";
    }
  };
  for (const format of ["png", "svg"] as const) {
    const button =
      french && format === "png" ? french.png : get(prefix + format);
    button.onclick = async () => {
      clear();
      const id = generation;
      try {
        const svg = chart();
        if (!svg) return;
        const url = await imageUrl(svg, format);
        if (id !== generation) return;
        download.download = filename() + "." + format;
        download.href = url;
        const label = format.toUpperCase();
        download.textContent = french
          ? `Télécharger à nouveau (${label})`
          : `Download ${label} again`;
        download.hidden = false;
        download.click();
      } catch {
        if (id === generation)
          notice.textContent =
            french?.failure ??
            (format === "png"
              ? "Couldn’t save the PNG. Try Save SVG instead."
              : "Couldn’t save the SVG. The numbers are available on this page.");
      }
    };
  }
  if (!french) {
    get("view-tools").hidden = false;
    get("view-static").hidden = true;
  }
  return clear;
}
