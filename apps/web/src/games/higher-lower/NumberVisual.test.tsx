/**
 * PR-11: tests for NumberVisual — derived `displayValue` during render
 * (revealed branch) instead of cascading setState inside useEffect.
 * RED specs lock the public contract before the refactor.
 */

import { act, render } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Stub framer-motion: render plain DOM, strip motion-only props
vi.mock('framer-motion', () => ({
  m: new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (typeof prop !== 'string') return undefined;
        // biome-ignore lint/suspicious/noExplicitAny: stub
        return React.forwardRef(({ children, ...props }: any, ref: any) => {
          const {
            initial,
            animate,
            exit,
            transition,
            whileHover,
            whileTap,
            variants,
            ...domProps
          } = props;
          const Tag = prop as keyof React.JSX.IntrinsicElements;
          return React.createElement(Tag, { ...domProps, ref }, children);
        });
      },
    },
  ),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('@/shared/lib/motion', () => ({
  spring: { bouncy: { type: 'spring' } },
}));

// Deterministic scramble: cryptoRandomInt returns sequence 41, 17, 88, ...
let scrambleIndex = 0;
const scrambleSeq = [41, 17, 88, 5, 99];
vi.mock('@/shared/lib/random', () => ({
  cryptoRandomInt: vi.fn(() => {
    const v = scrambleSeq[scrambleIndex % scrambleSeq.length];
    scrambleIndex += 1;
    return v;
  }),
}));

import { NumberVisual } from './NumberVisual';

const SCRAMBLE_MS = 50;
const FIGURE_SPACE = ' ';

function getDisplayedNumber(container: HTMLElement): string {
  // The number text lives in a <span class="font-mono">. Format is
  // padStart(2, FIGURE_SPACE) so single digits read like " 5".
  const span = container.querySelector('span.font-mono');
  if (!span) throw new Error('NumberVisual main number span not found');
  return span.textContent ?? '';
}

describe('NumberVisual', () => {
  beforeEach(() => {
    scrambleIndex = 0;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders padded initial 0 before any scramble tick when not revealed', () => {
    const { container } = render(
      <NumberVisual value={42} isRevealed={false} />,
    );

    const expected = String(0).padStart(2, FIGURE_SPACE);
    expect(getDisplayedNumber(container)).toBe(expected);
  });

  it('changes display value every SCRAMBLE_MS while not revealed', () => {
    const { container } = render(
      <NumberVisual value={42} isRevealed={false} />,
    );

    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS);
    });
    // First scramble tick: cryptoRandomInt → 41, +1 → 42
    expect(getDisplayedNumber(container)).toBe(String(42).padStart(2, FIGURE_SPACE));

    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS);
    });
    // Second scramble tick: cryptoRandomInt → 17, +1 → 18
    expect(getDisplayedNumber(container)).toBe(String(18).padStart(2, FIGURE_SPACE));
  });

  it('shows `value` immediately when isRevealed=true from initial mount', () => {
    const { container } = render(
      <NumberVisual value={42} isRevealed={true} />,
    );

    expect(getDisplayedNumber(container)).toBe(String(42).padStart(2, FIGURE_SPACE));
  });

  it('switches to `value` on reveal transition (false → true)', () => {
    const { container, rerender } = render(
      <NumberVisual value={73} isRevealed={false} />,
    );

    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS * 3);
    });

    rerender(<NumberVisual value={73} isRevealed={true} />);

    expect(getDisplayedNumber(container)).toBe(String(73).padStart(2, FIGURE_SPACE));
  });

  it('stops scrambling after reveal (no further ticks consumed)', () => {
    const { container, rerender } = render(
      <NumberVisual value={42} isRevealed={false} />,
    );

    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS);
    });

    rerender(<NumberVisual value={42} isRevealed={true} />);

    expect(vi.getTimerCount()).toBe(0);

    // Advance time massively; display must remain at `value`, not random
    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS * 100);
    });
    expect(getDisplayedNumber(container)).toBe(String(42).padStart(2, FIGURE_SPACE));
  });

  it('clears scramble interval on unmount (no leak)', () => {
    const { unmount } = render(
      <NumberVisual value={42} isRevealed={false} />,
    );

    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS);
    });

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('updates `value` while revealed without restarting the scramble', () => {
    const { container, rerender } = render(
      <NumberVisual value={10} isRevealed={true} />,
    );

    expect(getDisplayedNumber(container)).toBe(String(10).padStart(2, FIGURE_SPACE));

    rerender(<NumberVisual value={99} isRevealed={true} />);

    expect(getDisplayedNumber(container)).toBe(String(99).padStart(2, FIGURE_SPACE));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('accepts comparison="winner" without throwing (R2 T1)', () => {
    const { container } = render(
      <NumberVisual value={42} isRevealed={true} comparison="winner" />,
    );
    expect(getDisplayedNumber(container)).toBe(String(42).padStart(2, FIGURE_SPACE));
  });

  it('accepts comparison="dimmed" without throwing (R2 T1)', () => {
    const { container } = render(
      <NumberVisual value={42} isRevealed={true} comparison="dimmed" />,
    );
    expect(getDisplayedNumber(container)).toBe(String(42).padStart(2, FIGURE_SPACE));
  });

  it('comparison defaults to "idle" when omitted (R2 T1)', () => {
    const { container } = render(
      <NumberVisual value={42} isRevealed={true} />,
    );
    expect(getDisplayedNumber(container)).toBe(String(42).padStart(2, FIGURE_SPACE));
  });

  it('survives unmount mid-scramble without state-update-on-unmounted warnings (R2 M1)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<NumberVisual value={42} isRevealed={false} />);

    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS - 1);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(SCRAMBLE_MS * 10);
    });

    expect(vi.getTimerCount()).toBe(0);
    const warnings = errorSpy.mock.calls.filter((args) =>
      String(args[0]).includes('unmounted component'),
    );
    expect(warnings).toHaveLength(0);
    errorSpy.mockRestore();
  });
});
