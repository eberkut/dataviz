import { imageUrl, shareView } from "./download";

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

export function bindViewTools(viewUrl: () => string, chart: () => string) {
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
          location.pathname.split("/").at(-2) +
          "-" +
          tools.dataset.edition! +
          "." +
          format;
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
  get("view-static").hidden = true;
  return clear;
}
