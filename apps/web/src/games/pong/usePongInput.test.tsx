/**
 * usePongInput tests — wires mouse, touch, keyboard listeners onto the canvas
 * and window. Mutations land on refs (no React state).
 *
 * Strategy: render a thin host component that creates the canvas ref + the
 * refs the hook needs, then dispatch DOM events and assert the refs mutated.
 */

import { render } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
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
  const { unmount } = render(<Host onMount={(c) => { captured = c; }} />);
  if (!captured) throw new Error('Host did not mount');
  // Stub the bounding rect so the mouse formula is deterministic.
  const cap = captured as Captured;
  (cap.canvas as HTMLCanvasElement).getBoundingClientRect = () =>
    ({ top: 0, left: 0, height: 500, width: 800, right: 800, bottom: 500, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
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

