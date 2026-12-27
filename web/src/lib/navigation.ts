export function editionUrl(
  params: URLSearchParams,
  edition: string,
  digest: string,
) {
  const query = new URLSearchParams(params);
  query.set("edition", edition);
  query.set("sha256", digest);
  return location.origin + location.pathname + "?" + query;
}

export function differentEdition(
  params: URLSearchParams,
  edition: string,
  digest: string,
) {
  return (
    (params.has("edition") && params.get("edition") !== edition) ||
    (params.has("sha256") && params.get("sha256") !== digest)
  );
}

// Only compare options explicitly supplied in the link. Omitted options use defaults.
export function adjustedOptions(params: URLSearchParams, state: object) {
  return Object.entries(state).some(
    ([key, value]) =>
      params.has(key) &&
      params.get(key) !==
        String(typeof value === "boolean" ? Number(value) : value),
  );
}

// Browsers can rate-limit history writes. Keep rendering while the latest
// request waits, and discard it when the visitor goes Back.
interface Push {
  previous?: string;
  origin?: string;
  destination?: string;
}

export function createNavigation(
  history: Pick<History, "pushState" | "replaceState">,
) {
  let search = location.search;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { url: string; push?: Push } | undefined;

  function cancel() {
    clearTimeout(timer);
    pending = undefined;
  }

  function schedule(url: string, push?: Push, immediate = false) {
    cancel();
    pending = { url, push };
    function write(delay = 250) {
      try {
        if (push) {
          if (push.previous || push.origin) {
            history.replaceState({ focusId: push.origin }, "", push.previous);
            // A rejected push must not repeat a successful replacement.
            push.previous = push.origin = undefined;
          }
          history.pushState({ focusId: push.destination }, "", url);
        } else {
          history.replaceState(null, "", url);
        }
        search = location.search;
        pending = undefined;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "SecurityError"))
          throw error;
        if (delay <= 8000) timer = setTimeout(() => write(delay * 2), delay);
      }
    }
    if (push || immediate) write();
    else timer = setTimeout(write, 150);
  }
  return {
    cancel,
    // A native fragment change also fires popstate. Only reparse the
    // selection on a real query change or when abandoning an unwritten edit.
    selectionChanged() {
      const changed = pending !== undefined || search !== location.search;
      search = location.search;
      return changed;
    },
    bindSections() {
      document
        .querySelectorAll<HTMLAnchorElement>('a[href^="#"]')
        .forEach((link, index) => {
          link.id ||= "jump-" + index;
          link.addEventListener("click", (event) => {
            if (
              event.defaultPrevented ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            let target = document.getElementById(link.hash.slice(1));
            if (!target) return;
            event.preventDefault();
            if (target instanceof HTMLDetailsElement) {
              target.open = true;
              target = target.querySelector("summary")!;
            }
            if (pending || location.hash !== link.hash)
              this.push(
                (pending?.url ?? location.search).split("#")[0] + link.hash,
                link.id,
                target.id,
              );
            if (target.tabIndex < 0) target.tabIndex = -1;
            target.focus({ preventScroll: true });
            target.scrollIntoView();
          });
        });
    },
    flush() {
      if (pending && !pending.push) schedule(pending.url, undefined, true);
    },
    replace(url: string) {
      // Keep a pending navigation distinct from the last committed page.
      schedule(url, pending?.push);
    },
    push(url: string, origin?: string, destination?: string) {
      const previous = pending?.push ? pending.push.previous : pending?.url;
      schedule(url, { previous, origin, destination });
    },
  };
}
