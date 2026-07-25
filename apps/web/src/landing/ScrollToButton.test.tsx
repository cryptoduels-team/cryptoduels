/**
 * ScrollToButton tests — smooth-scrolls to a target element using rAF + a cubic
 * ease. We stub document.getElementById, getBoundingClientRect, window.scrollY,
 * window.scrollTo, and requestAnimationFrame to drive the animation step deterministically.
 *
 * Coverage targets:
 *   - render contract (button with type=button, className/style passthrough, children)
 *   - click with valid target → window.scrollTo invoked with the eased offset
 *   - click with missing target → early return, no scrollTo
 *   - eased cubic produces 1.0 at progress=1 (final position lands exactly on target)
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollToButton } from '@/landing/ScrollToButton';

let scrollToCalls: Array<[number, number]> = [];
let originalScrollTo: typeof window.scrollTo;

beforeEach(() => {
  scrollToCalls = [];
  originalScrollTo = window.scrollTo;
  // jsdom does not implement scrollTo — install a capturing stub.
  window.scrollTo = ((x: number, y: number) => {
    scrollToCalls.push([x, y]);
  }) as typeof window.scrollTo;
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
});

afterEach(() => {
  window.scrollTo = originalScrollTo;
  vi.restoreAllMocks();
});

describe('ScrollToButton — render contract', () => {
  it('STB.1 — renders a type="button" with children, className and style passthrough', () => {
    render(
      <ScrollToButton targetId="x" className="extra" style={{ color: 'red' }}>
        click me
      </ScrollToButton>,
    );
    const btn = screen.getByRole('button', { name: 'click me' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).toHaveClass('extra');
    expect(btn).toHaveStyle({ color: 'rgb(255, 0, 0)' });
  });
});

describe('ScrollToButton — missing target branch', () => {
  it('STB.2 — click with non-existent target returns early (no scrollTo)', () => {
    render(<ScrollToButton targetId="does-not-exist">go</ScrollToButton>);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(scrollToCalls).toEqual([]);
  });
});

describe('ScrollToButton — happy path with rAF stub', () => {
  it('STB.3 — runs the eased scroll loop and lands on target offset on final frame', () => {
    // Install a target element at scroll offset 500.
    const target = document.createElement('div');
    target.id = 'target-section';
    document.body.appendChild(target);
    target.getBoundingClientRect = () =>
      ({
        top: 500,
        left: 0,
        right: 0,
        bottom: 0,
        height: 0,
        width: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    // Drive rAF by hand. The component computes elapsed via timestamp − startTime,
    // and progress = min(elapsed / 600, 1). So feeding timestamps 0 then 600
    // forces a single eased step that lands on progress=1 → eased=1 → scrollTo
    // to start(0) + distance(500) * 1 = 500.
    // Box the callback in a ref-style object so the closure assignment is visible
    // to TS through property access (a `let x: T | null = null` would narrow to
    // `null` and `x?.()` would resolve to `never` despite the explicit union).
    const rafRef: { current: ((ts: number) => void) | null } = { current: null };
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(
      (cb: (timestamp: number) => void) => {
        rafRef.current = cb as (ts: number) => void;
        return 1 as unknown as number;
      },
    );

    render(<ScrollToButton targetId="target-section">go</ScrollToButton>);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));

    // First step: timestamp=0 → startTime=0, progress=0, eased=0, scrollTo(0,0).
    rafRef.current?.(0);
    // Second step: timestamp=600 → progress=1, eased=1, scrollTo(0,500), loop exits.
    rafRef.current?.(600);

    expect(scrollToCalls.at(-1)).toEqual([0, 500]);
  });

  it('STB.4 — early progress (timestamp=300, half-way) lands somewhere between start and end', () => {
    const target = document.createElement('div');
    target.id = 'mid-section';
    document.body.appendChild(target);
    target.getBoundingClientRect = () =>
      ({
        top: 1000,
        left: 0,
        right: 0,
        bottom: 0,
        height: 0,
        width: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const rafRef: { current: ((ts: number) => void) | null } = { current: null };
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(
      (cb: (timestamp: number) => void) => {
        rafRef.current = cb as (ts: number) => void;
        return 1 as unknown as number;
      },
    );

    render(<ScrollToButton targetId="mid-section">go</ScrollToButton>);
    fireEvent.click(screen.getByRole('button', { name: 'go' }));

    rafRef.current?.(0);
    rafRef.current?.(300); // progress = 0.5, eased = 0.5 by easeInOutCubic symmetry
    const [, y] = scrollToCalls.at(-1) ?? [0, 0];
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(1000);
    // easeInOutCubic(0.5) = 0.5 exactly → 0 + 1000 * 0.5 = 500
    expect(y).toBeCloseTo(500, 1);
  });
});
