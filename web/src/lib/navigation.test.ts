import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNavigation } from "./navigation";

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
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes only the last continuous selection", () => {
    const { navigation, history } = setup();
    for (let i = 0; i < 120; i++) navigation.replace("?i=" + i);
    expect(history.replaceState).not.toHaveBeenCalled();
    expect(navigation.pendingUrl).toBe("?i=119");
    vi.runAllTimers();
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
      null,
      "",
      "?i=119",
    );
    expect(navigation.pendingUrl).toBeUndefined();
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
    expect(navigation.pendingUrl).toBeUndefined();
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
});
