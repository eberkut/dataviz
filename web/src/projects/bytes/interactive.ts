import { createNavigation } from "../../lib/navigation";
import { bindViewTools } from "../../lib/view-tools";
import { snapshot } from "./schema";
import { compose } from "./export";
import type { Experiment } from "./types";

export function start(main: Experiment, observations?: Experiment) {
  const root = document.getElementById("experiment")!;
  const question = document.getElementById("question")!;
  const basis = document.getElementById("basis")!;
  const message = document.getElementById("invalid-link")!;
  const source = document.getElementById("snapshot")!;
  const digest = source.dataset.sha256!;
  const data = snapshot.parse(JSON.parse(source.textContent!));
  const nav = createNavigation(history);
  const views = document.querySelectorAll<HTMLAnchorElement>(".views a");
  const heading = question.textContent;
  const label = basis.textContent;
  let current: Experiment;
  let controller: ReturnType<Experiment["mount"]>;
  let selection: URLSearchParams;
  const url = () => {
    const link = new URL(location.pathname, location.origin);
    link.searchParams.set("edition", data.edition);
    link.searchParams.set("sha256", digest);
    if (observations)
      link.searchParams.set(
        "view",
        current === main ? "model" : "observations",
      );
    selection.forEach((value, key) => link.searchParams.set(key, value));
    return link.href;
  };
  const clear = bindViewTools(url, () =>
    compose(controller.print(), data.edition, url()),
  );
  let sliding = false;
  function commit(params: URLSearchParams, continuous = false) {
    clear();
    message.hidden = true;
    selection = params;
    const next = url();
    if (sliding) nav.replace(next);
    else if (next !== location.href) nav.push(next);
    sliding = continuous;
  }
  function restore(search = location.search) {
    sliding = false;
    const params = new URLSearchParams(search);
    let target = main;
    message.hidden = true;
    try {
      if ([...params.keys()].some((key) => params.getAll(key).length > 1))
        throw Error();
      if (
        (params.has("edition") && params.get("edition") !== data.edition) ||
        (params.has("sha256") && params.get("sha256") !== digest)
      )
        throw Error();
      const view = params.get("view");
      if (view === "observations" && observations) target = observations;
      else if (view !== null && (!observations || view !== "model"))
        throw Error();
      for (const key of ["edition", "sha256", "view"]) params.delete(key);
      selection = target.normalize(params, data);
      for (const key of params.keys()) if (!selection.has(key)) throw Error();
    } catch {
      selection = target.normalize(new URLSearchParams(), data);
      message.hidden = false;
      message.textContent =
        "This link has an unavailable edition or invalid selection. Showing the starting example for " +
        data.edition +
        ".";
    }
    if (current !== target) {
      const fresh = !!controller || target !== main;
      controller?.destroy?.();
      current = target;
      if (observations) {
        question.textContent =
          current === main
            ? heading
            : "Do faster downloads mean shorter waits?";
        basis.textContent = current === main ? label : "M-Lab · measured";
        for (const link of views) {
          if (link.id === (current === main ? "model" : "observations"))
            link.setAttribute("aria-current", "page");
          else link.removeAttribute("aria-current");
        }
      }
      const container = fresh
        ? document.createElement("div")
        : (root.firstElementChild as HTMLElement);
      if (fresh) {
        if (current === main) container.innerHTML = main.initial(data);
        root.replaceChildren(container);
      }
      controller = current.mount(container, data, commit);
    }
    controller.restore(selection);
  }
  restore();
  if (observations) {
    const model = document.querySelector<HTMLAnchorElement>("#model")!;
    const measured =
      document.querySelector<HTMLAnchorElement>("#observations")!;
    // Without JavaScript the fragment points to the static monthly table.
    measured.hash = "";
    document.addEventListener("click", (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return;
      const link = event.target.closest(".views a, a[data-measured]");
      if (!link) return;
      event.preventDefault();
      const active = current === main ? model : measured;
      if (link === active) return;
      active.href = url();
      clear();
      restore((link === model ? model : measured).search);
      nav.push(url());
      if (link !== model && link !== measured) {
        measured.focus({ preventScroll: true });
        measured.scrollIntoView({ block: "start" });
      }
    });
  }
  const reset = document.getElementById("restart")!;
  reset.hidden = false;
  reset.onclick = () => {
    const defaults = current.normalize(new URLSearchParams(), data);
    controller.restore(defaults);
    commit(defaults);
  };
  root.addEventListener("change", () => {
    sliding = false;
    nav.flush();
  });
  window.addEventListener("popstate", () => {
    if (nav.selectionChanged()) {
      nav.cancel();
      restore();
    }
  });
  nav.bindSections();
  performance.mark("chart-ready");
}
