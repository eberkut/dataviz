import { imageUrl, shareView } from "./download";

export function byId<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

export function readSnapshot<T>(parse: (raw: unknown) => T, label: string) {
  try {
    const source = byId("snapshot");
    const data = parse(JSON.parse(source.textContent));
    return { data, digest: source.dataset.sha256! };
  } catch (cause) {
    byId("view-static").textContent =
      "The interactive figures could not be verified. Only the starting example is available.";
    throw new Error(`Invalid ${label} snapshot`, { cause });
  }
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
  const download = byId<HTMLAnchorElement>(prefix + "download");
  const notice = french?.notice ?? byId("view-notice");
  const manual = byId<HTMLInputElement>(prefix + "link");
  const fallback = manual.closest("label") ?? manual;
  const filename =
    french?.filename ??
    (() =>
      location.pathname.split("/").at(-2) +
      "-" +
      byId("view-tools").dataset.edition!);

  let generation = 0;
  function clear() {
    generation++;
    download.hidden = true;
    download.removeAttribute("href");
    fallback.hidden = true;
    notice.textContent = "";
  }
  window.addEventListener("popstate", clear);
  byId(prefix + "share").onclick = async () => {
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
      french && format === "png" ? french.png : byId(prefix + format);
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
    byId("view-tools").hidden = false;
    byId("view-static").hidden = true;
  }
  return clear;
}
