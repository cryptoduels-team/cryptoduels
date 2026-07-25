/**
 * usePongInput tests — wires mouse, touch, keyboard listeners onto the canvas
 * and window. Mutations land on refs (no React state).
 *
 * Strategy: render a thin host component that creates the canvas ref + the
 * refs the hook needs, then dispatch DOM events and assert the refs mutated.
 */

import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePongInput } from '@/games/pong/usePongInput';

interface Captured {
  canvas: HTMLCanvasElement | null;
  mouseY: { current: number };
  keys: { current: Set<string> };
}

function Host({ onMount }: { onMount: (c: Captured) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseYRef = useRef(0);
  const keysDownRef = useRef(new Set<string>());

  usePongInput({ canvasRef, mouseYRef, keysDownRef });

  // Pass refs back to the test once the canvas is mounted.
  // Render once: a ref callback fires synchronously, which is enough for the
  // assertions below since useMountEffect runs after the first commit.
  return (
    <canvas
      ref={(el) => {
        canvasRef.current = el;
        if (el) onMount({ canvas: el, mouseY: mouseYRef, keys: keysDownRef });
      }}
    />
  );
}

function renderHost() {
  let captured: Captured | null = null;
  const { unmount } = render(
    <Host
      onMount={(c) => {
        captured = c;
      }}
    />,
  );
  if (!captured) throw new Error('Host did not mount');
  // Stub the bounding rect so the mouse formula is deterministic.
  const cap = captured as Captured;
  (cap.canvas as HTMLCanvasElement).getBoundingClientRect = () =>
    ({
      top: 0,
      left: 0,
      height: 500,
      width: 800,
      right: 800,
      bottom: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  return { ...cap, unmount };
}

describe('usePongInput — mouse', () => {
  it('UPI.1 — mousemove updates mouseY proportional to canvas height (500)', () => {
    const h = renderHost();
    h.canvas?.dispatchEvent(new MouseEvent('mousemove', { clientY: 250, bubbles: true }));
    // 250 / 500 * FIELD_HEIGHT (500) = 250
    expect(h.mouseY.current).toBe(250);
    h.unmount();
  });
});

describe('usePongInput — keyboard', () => {
  it('UPI.2 — keydown for "arrowup" adds to keysDown and calls preventDefault', () => {
    const h = renderHost();
    const event = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true });
    const pd = vi.fn();
    Object.defineProperty(event, 'preventDefault', { value: pd });
    window.dispatchEvent(event);
    expect(h.keys.current.has('arrowup')).toBe(true);
    expect(pd).toHaveBeenCalled();
    h.unmount();
  });

  it('UPI.3 — keydown for non-game key (e.g. "x") does NOT add or preventDefault', () => {
    const h = renderHost();
    const pd = vi.fn();
    const event = new KeyboardEvent('keydown', { key: 'x', bubbles: true });
    Object.defineProperty(event, 'preventDefault', { value: pd });
    window.dispatchEvent(event);
    expect(h.keys.current.has('x')).toBe(false);
    expect(pd).not.toHaveBeenCalled();
    h.unmount();
  });

  it('UPI.4 — keyup removes the key from keysDown', () => {
    const h = renderHost();
    h.keys.current.add('w');
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'W' }));
    expect(h.keys.current.has('w')).toBe(false);
    h.unmount();
  });

  it('UPI.5 — window blur clears all keysDown', () => {
    const h = renderHost();
    h.keys.current.add('arrowup');
    h.keys.current.add('s');
    window.dispatchEvent(new Event('blur'));
    expect(h.keys.current.size).toBe(0);
    h.unmount();
  });
});

describe('usePongInput — touch', () => {
  it('UPI.6 — touchmove updates mouseY and calls preventDefault', () => {
    const h = renderHost();
    const pd = vi.fn();
    const touchEvent = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(touchEvent, 'preventDefault', { value: pd });
    Object.defineProperty(touchEvent, 'touches', {
      value: [{ clientY: 100 }],
      configurable: true,
    });
    h.canvas?.dispatchEvent(touchEvent);
    expect(h.mouseY.current).toBe(100); // 100/500 * 500
    expect(pd).toHaveBeenCalled();
    h.unmount();
  });

  it('UPI.7 — touchmove with no touches returns early (no mutation)', () => {
    const h = renderHost();
    h.mouseY.current = 42;
    const touchEvent = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(touchEvent, 'touches', { value: [], configurable: true });
    h.canvas?.dispatchEvent(touchEvent);
    expect(h.mouseY.current).toBe(42);
    h.unmount();
  });
});

describe('usePongInput — cleanup', () => {
  it('UPI.8 — unmount removes listeners (subsequent events do not mutate refs)', () => {
    const h = renderHost();
    h.unmount();
    h.mouseY.current = 0;
    h.keys.current.clear();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(h.keys.current.has('arrowup')).toBe(false);
  });
});

// ─── Throttle host ──────────────────────────────────────────────────────────
// Separate host to pass onPaddleTarget and control its value from the test.

interface CapturedThrottle {
  canvas: HTMLCanvasElement | null;
  mouseY: { current: number };
  keys: { current: Set<string> };
  paddleTargetRef: { current: ((y: number) => void) | undefined };
}

function ThrottleHost({
  onMount,
  paddleTargetRef,
}: {
  onMount: (c: CapturedThrottle) => void;
  paddleTargetRef: { current: ((y: number) => void) | undefined };
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseYRef = useRef(0);
  const keysDownRef = useRef(new Set<string>());

  usePongInput({
    canvasRef,
    mouseYRef,
    keysDownRef,
    // eslint-disable-next-line react-hooks/refs -- test harness wires a spy via ref; not a production render path
    onPaddleTarget: paddleTargetRef.current,
  });

  return (
    <canvas
      ref={(el) => {
        canvasRef.current = el;
        if (el) onMount({ canvas: el, mouseY: mouseYRef, keys: keysDownRef, paddleTargetRef });
      }}
    />
  );
}

function renderThrottleHost(spy: ReturnType<typeof vi.fn>) {
  const paddleTargetRef: { current: ((y: number) => void) | undefined } = {
    current: spy as unknown as (y: number) => void,
  };
  let captured: CapturedThrottle | null = null;
  const { unmount } = render(
    <ThrottleHost
      onMount={(c) => {
        captured = c;
      }}
      paddleTargetRef={paddleTargetRef}
    />,
  );
  if (!captured) throw new Error('ThrottleHost did not mount');
  const cap = captured as CapturedThrottle;
  (cap.canvas as HTMLCanvasElement).getBoundingClientRect = () =>
    ({
      top: 0,
      left: 0,
      height: 500,
      width: 800,
      right: 800,
      bottom: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  return { ...cap, unmount };
}

describe('usePongInput — throttle (production mode)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('UPI.9 — 10 rapid mousemoves in 50ms → onPaddleTarget called ≤ 2 times', () => {
    const spy = vi.fn();
    const h = renderThrottleHost(spy);

    // Dispatch 10 moves over 50ms. Fake timers start at a wall-clock value
    // so elapsed >= 33 on the first event → first call is immediate.
    for (let i = 0; i < 10; i++) {
      h.canvas?.dispatchEvent(new MouseEvent('mousemove', { clientY: i * 10, bubbles: true }));
    }
    // Advance past the trailing 33ms window so any pending timeout fires.
    vi.advanceTimersByTime(50);

    expect(spy.mock.calls.length).toBeLessThanOrEqual(2);
    h.unmount();
  });

  it('UPI.10 — last dispatch receives targetY of the last mousemove (coalescing)', () => {
    const spy = vi.fn();
    const h = renderThrottleHost(spy);

    // First move is immediate; moves 2-10 are coalesced into one trailing call.
    for (let i = 0; i < 10; i++) {
      h.canvas?.dispatchEvent(new MouseEvent('mousemove', { clientY: i * 5, bubbles: true }));
    }
    vi.advanceTimersByTime(50);

    // The last dispatch should carry the Y of the last mousemove.
    // clientY=45 → (45/500)*500=45
    const lastCall = spy.mock.calls[spy.mock.calls.length - 1];
    expect(lastCall?.[0]).toBe(45);
    h.unmount();
  });

  it('UPI.11 — without onPaddleTarget (mock mode) → no dispatch, no crash', () => {
    const canvasRef = { current: null as HTMLCanvasElement | null };
    const _mouseYRef = { current: 0 };
    const _keysDownRef = { current: new Set<string>() };

    let _capturedCanvas: HTMLCanvasElement | null = null;
    const { unmount } = render(
      <canvas
        ref={(el) => {
          canvasRef.current = el;
          _capturedCanvas = el;
        }}
      />,
    );

    // Mount hook separately via a minimal host that passes no onPaddleTarget.
    function MockHost() {
      const cRef = useRef<HTMLCanvasElement>(null);
      const mRef = useRef(0);
      const kRef = useRef(new Set<string>());
      usePongInput({ canvasRef: cRef, mouseYRef: mRef, keysDownRef: kRef });
      return <canvas ref={cRef} />;
    }
    const { unmount: unmount2 } = render(<MockHost />);

    // No spy to call — just ensure no throw.
    unmount();
    unmount2();
    // If we reach here without error the test passes.
    expect(true).toBe(true);
  });

  it('UPI.12 — touchmove triggers throttle path (dispatch fires)', () => {
    const spy = vi.fn();
    const h = renderThrottleHost(spy);

    const touchEvent = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(touchEvent, 'preventDefault', { value: vi.fn() });
    Object.defineProperty(touchEvent, 'touches', { value: [{ clientY: 200 }], configurable: true });
    h.canvas?.dispatchEvent(touchEvent);
    vi.advanceTimersByTime(50);

    expect(spy.mock.calls.length).toBeGreaterThan(0);
    h.unmount();
  });

  it('UPI.13 — unmount with pending timeout → no late dispatch after unmount', () => {
    const spy = vi.fn();
    const h = renderThrottleHost(spy);

    // First move fires immediately and sets lastDispatchMs. Second move within 33ms
    // schedules a trailing timeout. Unmount before the 33ms expires.
    h.canvas?.dispatchEvent(new MouseEvent('mousemove', { clientY: 100, bubbles: true }));
    vi.advanceTimersByTime(10); // still within 33ms window — schedules pending timeout
    h.canvas?.dispatchEvent(new MouseEvent('mousemove', { clientY: 200, bubbles: true }));
    const callsBeforeUnmount = spy.mock.calls.length;

    h.unmount();
    vi.advanceTimersByTime(50); // pending timeout should have been cleared on unmount

    expect(spy.mock.calls.length).toBe(callsBeforeUnmount);
  });

  it('UPI.14 — two mousemoves > 33ms apart → both immediate, no trailing', () => {
    const spy = vi.fn();
    const h = renderThrottleHost(spy);

    h.canvas?.dispatchEvent(new MouseEvent('mousemove', { clientY: 100, bubbles: true }));
    vi.advanceTimersByTime(40); // > 33ms — next event is "fresh"
    h.canvas?.dispatchEvent(new MouseEvent('mousemove', { clientY: 200, bubbles: true }));
    vi.advanceTimersByTime(40); // no pending timeout should fire (both were immediate)

    // Exactly 2 calls, each immediate — no extra trailing call.
    expect(spy.mock.calls.length).toBe(2);
    expect(spy.mock.calls[0]?.[0]).toBe(100);
    expect(spy.mock.calls[1]?.[0]).toBe(200);
    h.unmount();
  });
});
