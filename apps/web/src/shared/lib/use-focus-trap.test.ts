/** use-focus-trap.test.ts — focus trap hook for keyboard accessibility (WCAG 2.2).
 *  Verifies Tab cycling, Shift+Tab wrap, focus restore on unmount, and
 *  graceful handling of containers with no focusable elements. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useFocusTrap } from "@/shared/lib/use-focus-trap";

function createContainerWithFocusables(): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = `
    <button id="first">First</button>
    <a href="#" id="middle">Middle</a>
    <input type="text" id="last" />
  `;
  document.body.appendChild(container);
  return container;
}

function dispatchTab(shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(event);
  return event;
}

describe("useFocusTrap", () => {
  let container: HTMLElement;

  beforeEach(() => {
    container = createContainerWithFocusables();
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
  });

  it("returns a ref callback to attach to the container", () => {
    const { result } = renderHook(() => useFocusTrap());
    expect(typeof result.current).toBe("function");
  });

  it("focuses the first focusable element on mount", () => {
    const { result } = renderHook(() => useFocusTrap());
    act(() => {
      result.current(container);
    });
    const first = container.querySelector("#first") as HTMLElement;
    expect(document.activeElement).toBe(first);
  });

  it("cycles Tab from last element back to first", () => {
    const { result } = renderHook(() => useFocusTrap());
    act(() => {
      result.current(container);
    });
    const last = container.querySelector("#last") as HTMLElement;
    last.focus();
    expect(document.activeElement).toBe(last);

    dispatchTab(false);
    const first = container.querySelector("#first") as HTMLElement;
    expect(document.activeElement).toBe(first);
  });

  it("wraps Shift+Tab from first element back to last", () => {
    const { result } = renderHook(() => useFocusTrap());
    act(() => {
      result.current(container);
    });
    const first = container.querySelector("#first") as HTMLElement;
    first.focus();
    expect(document.activeElement).toBe(first);

    dispatchTab(true);
    const last = container.querySelector("#last") as HTMLElement;
    expect(document.activeElement).toBe(last);
  });

  it("restores focus to previously focused element on unmount", () => {
    const trigger = document.createElement("button");
    trigger.id = "trigger";
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { result, unmount } = renderHook(() => useFocusTrap());
    act(() => {
      result.current(container);
    });
    expect(document.activeElement).not.toBe(trigger);

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("handles containers with no focusable elements gracefully", () => {
    const emptyContainer = document.createElement("div");
    emptyContainer.innerHTML = "<p>No focusable elements here</p>";
    document.body.appendChild(emptyContainer);

    const { result } = renderHook(() => useFocusTrap());
    expect(() => {
      act(() => {
        result.current(emptyContainer);
      });
    }).not.toThrow();

    emptyContainer.remove();
  });
});
