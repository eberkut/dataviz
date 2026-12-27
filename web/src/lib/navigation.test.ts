import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNavigation,
  editionUrl,
  differentEdition,
  adjustedOptions,
} from "./navigation";

function setup() {
  const history = { pushState: vi.fn(), replaceState: vi.fn() };
  return { history, navigation: createNavigation(history) };
}
function rateLimited() {
  throw new DOMException("History rate limit", "SecurityError");
}

describe("browser history", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("location", new URL("https://example.org/story/?v=1"));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps edition checks separate from changes to supplied options", () => {
    const options = new URLSearchParams("port=A+B&split=0");
    const link = new URL(editionUrl(options, "2025", "abc"));
    expect(link.href).toBe(
      "https://example.org/story/?port=A+B&split=0&edition=2025&sha256=abc",
    );
    expect(differentEdition(options, "2025", "abc")).toBe(false);
    expect(differentEdition(link.searchParams, "2025", "abc")).toBe(false);
    expect(differentEdition(link.searchParams, "2026", "abc")).toBe(true);
    expect(differentEdition(link.searchParams, "2025", "xyz")).toBe(true);
    expect(
      adjustedOptions(options, { port: "A B", split: false, year: 2025 }),
    ).toBe(false);
    expect(adjustedOptions(options, { split: true })).toBe(true);
  });

  it("writes only the last continuous selection", () => {
    const { navigation, history } = setup();
    for (let i = 0; i < 120; i++) navigation.replace("?i=" + i);
    expect(history.replaceState).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
      null,
      "",
      "?i=119",
    );
  });

  it("commits the final slider value immediately without duplicating history", () => {
    const { navigation, history } = setup();
    navigation.replace("?v=2");
    navigation.flush();
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "?v=2");
    navigation.flush();
    vi.runAllTimers();
    expect(history.replaceState).toHaveBeenCalledTimes(1);
  });

  it("flushes the slider and records focus before intentional navigation", () => {
    const { navigation, history } = setup();
    navigation.replace("?v=1");
    navigation.push("?v=2", "control", "title");
    vi.runAllTimers();
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
      { focusId: "control" },
      "",
      "?v=1",
    );
    expect(history.pushState).toHaveBeenCalledExactlyOnceWith(
      { focusId: "title" },
      "",
      "?v=2",
    );
    expect(history.replaceState).toHaveBeenCalledBefore(history.pushState);
  });

  it("retries a rejected write without reviving an obsolete URL", () => {
    const { navigation, history } = setup();
    history.replaceState
      .mockImplementationOnce(rateLimited)
      .mockImplementationOnce(rateLimited);
    navigation.replace("?v=1");
    vi.advanceTimersByTime(150);
    navigation.replace("?v=2");
    vi.runAllTimers();
    expect(history.replaceState.mock.calls.map((args) => args[2])).toEqual([
      "?v=1",
      "?v=2",
      "?v=2",
    ]);
  });

  it("never replaces the Back destination with a rejected push", () => {
    const { navigation, history } = setup();
    history.pushState
      .mockImplementationOnce(rateLimited)
      .mockImplementationOnce(rateLimited);
    navigation.replace("?v=1");
    navigation.push("?v=2");
    navigation.push("?v=3");
    navigation.replace("?v=4");
    vi.runAllTimers();
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
      { focusId: undefined },
      "",
      "?v=1",
    );
    expect(history.pushState).toHaveBeenLastCalledWith(
      { focusId: undefined },
      "",
      "?v=4",
    );
  });

  it("cancels the retry on history traversal", () => {
    const { navigation, history } = setup();
    history.pushState.mockImplementation(rateLimited);
    navigation.push("?v=3");
    navigation.cancel();
    vi.runAllTimers();
    expect(history.pushState).toHaveBeenCalledTimes(1);
  });

  it("bounds retries when the browser keeps rejecting writes", () => {
    const { navigation, history } = setup();
    history.pushState.mockImplementation(rateLimited);
    navigation.push("?v=4");
    vi.runAllTimers();
    expect(history.pushState).toHaveBeenCalledTimes(7);
  });

  it("does not suppress unrelated failures", () => {
    const { navigation, history } = setup();
    history.pushState.mockImplementation(() => {
      throw new TypeError("bad input");
    });
    expect(() => navigation.push("?v=5")).toThrow(TypeError);
  });

  it("distinguishes fragment traversal from a selection change or an abandoned edit", () => {
    const { navigation } = setup();
    location.hash = "#sources";
    expect(navigation.selectionChanged()).toBe(false);
    location.search = "?v=2";
    expect(navigation.selectionChanged()).toBe(true);
    expect(navigation.selectionChanged()).toBe(false);
    navigation.replace("?v=3");
    expect(navigation.selectionChanged()).toBe(true);
    navigation.cancel();
  });

  it("preserves focus and pending edits when jumping to a section", () => {
    const { navigation, history } = setup();
    const jump = Object.assign(new EventTarget(), { id: "", hash: "#sources" });
    const target = {
      id: "sources",
      tabIndex: -1,
      focus: vi.fn(),
      scrollIntoView: vi.fn(),
    };
    class Details {
      open = false;
      querySelector = () => ({ ...target, id: "summary", tabIndex: 0 });
    }
    const panel = new Details();
    vi.stubGlobal("HTMLDetailsElement", Details);
    vi.stubGlobal("document", {
      querySelectorAll: () => [jump],
      getElementById: vi
        .fn()
        .mockReturnValueOnce(null)
        .mockReturnValueOnce(target)
        .mockReturnValue(panel),
    });
    navigation.bindSections();
    const click = () =>
      jump.dispatchEvent(new Event("click", { cancelable: true }));
    expect(
      jump.dispatchEvent(
        Object.assign(new Event("click", { cancelable: true }), {
          ctrlKey: true,
        }),
      ),
    ).toBe(true);
    expect(click()).toBe(true);
    expect(click()).toBe(false);
    expect(history.pushState).toHaveBeenLastCalledWith(
      { focusId: "sources" },
      "",
      "?v=1#sources",
    );
    location.hash = "#sources";
    click();
    expect(history.pushState).toHaveBeenCalledTimes(1);
    expect(panel.open).toBe(true);
    navigation.replace("?v=3");
    click();
    expect(history.replaceState).toHaveBeenLastCalledWith(
      { focusId: jump.id },
      "",
      "?v=3",
    );
    expect(history.pushState).toHaveBeenLastCalledWith(
      { focusId: "summary" },
      "",
      "?v=3#sources",
    );
    expect(target.scrollIntoView).toHaveBeenCalledTimes(3);
  });
});
