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
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { url: string; push?: Push } | undefined;

  function cancel() {
    clearTimeout(timer);
    pending = undefined;
  }

  function schedule(url: string, push?: Push) {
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
        pending = undefined;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "SecurityError"))
          throw error;
        if (delay <= 8000) timer = setTimeout(() => write(delay * 2), delay);
      }
    }
    if (push) write();
    else timer = setTimeout(write, 150);
  }
  return {
    cancel,
    get pendingUrl() {
      return pending?.url;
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
