/**
 * CoinFlipAnimation tests — orchestrates a 4-phase animation:
 *   suspense (2s) → flipping (1.5s) → reveal (0.5s) → feedback (0.8s) → onComplete
 *
 * We stub CoinVisual to observe rotateY/className/transition props, then drive
 * the state machine with vi.useFakeTimers + act(advanceTimersByTime).
 *
 * The forceSkip branch (data-reduce-motion="true") jumps straight to reveal
 * → feedback → onComplete, skipping all spin/flip choreography.
 */

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/games/coin-flip/CoinVisual', () => ({
  CoinVisual: ({
    rotateY,
    className,
    transition,
  }: {
    rotateY: number;
    className?: string;
    transition?: string;
  }) => (
    <div
      data-testid="coin-visual-stub"
      data-rotate-y={rotateY}
      data-class={className ?? ''}
      data-transition={transition ?? ''}
    />
  ),
}));

import { CoinFlipAnimation } from '@/games/coin-flip/CoinFlipAnimation';

const result = (winnerDisplay: 'CARA' | 'CRUZ') => ({
  winnerId: '0xwinner',
  loserId: '0xloser',
  winnerDisplay,
  loserDisplay: winnerDisplay === 'CARA' ? 'CRUZ' : 'CARA',
  isTie: false,
});

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.dataset.reduceMotion = 'false';
});

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.reduceMotion;
});

describe('CoinFlipAnimation — initial suspense phase', () => {
  it('CFA.1 — renders role="img" + aria-live + "Resolviendo en cadena…" while spinning', () => {
    render(<CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={vi.fn()} />);
    const root = screen.getByRole('img');
    expect(root).toHaveAttribute('aria-live', 'assertive');
    expect(root).toHaveAttribute('aria-label', 'Resolviendo duelo...');
    expect(screen.getByText('Resolviendo en cadena…')).toBeInTheDocument();
    // Suspense → CoinVisual spinning class + rotateY=0
    const coin = screen.getByTestId('coin-visual-stub');
    expect(coin).toHaveAttribute('data-class', 'animate-coin-spin');
    expect(coin).toHaveAttribute('data-rotate-y', '0');
  });
});

describe('CoinFlipAnimation — full happy path (CARA winner)', () => {
  it('CFA.2 — after 2s, transitions to flipping with rotateY = 1800 (5 turns + 0°)', () => {
    render(<CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText('Lanzando la moneda…')).toBeInTheDocument();
    const coin = screen.getByTestId('coin-visual-stub');
    expect(coin).toHaveAttribute('data-rotate-y', '1800');
    expect(coin).toHaveAttribute(
      'data-transition',
      'transform 1.5s cubic-bezier(0.22, 1, 0.36, 1)',
    );
  });

  it('CFA.3 — after 3.5s, reveal phase shows winnerDisplay text', () => {
    render(<CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    expect(screen.getByText('CARA')).toBeInTheDocument();
  });

  it('CFA.4 — after 4s, feedback phase reveals "gana el duelo"', () => {
    render(<CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByText('gana el duelo')).toBeInTheDocument();
  });

  it('CFA.5 — onComplete fires after the full ~4.8s sequence', () => {
    const onComplete = vi.fn();
    render(
      <CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={onComplete} />,
    );
    expect(onComplete).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(4800);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('CoinFlipAnimation — CRUZ winner lands on 180°', () => {
  it('CFA.6 — final rotateY after the flip is 1800 + 180 = 1980', () => {
    render(<CoinFlipAnimation result={result('CRUZ')} playerAddress="0x0" onComplete={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const coin = screen.getByTestId('coin-visual-stub');
    expect(coin).toHaveAttribute('data-rotate-y', '1980');
  });
});

describe('CoinFlipAnimation — forceSkip via data-reduce-motion', () => {
  it('CFA.7 — data-reduce-motion="true": face and caption at once, onComplete at 500 ms', () => {
    document.documentElement.dataset.reduceMotion = 'true';
    const onComplete = vi.fn();
    render(
      <CoinFlipAnimation result={result('CRUZ')} playerAddress="0x0" onComplete={onComplete} />,
    );
    // The face is snapped (no 1800° offset, no flip) AND the caption is already
    // there: reduced motion removes the journey, not the information.
    expect(screen.getByTestId('coin-visual-stub')).toHaveAttribute('data-rotate-y', '180');
    expect(screen.getByText('gana el duelo')).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('CoinFlipAnimation — prefers-reduced-motion', () => {
  it('CFA.9 — prefers-reduced-motion: reduce shows result immediately, onComplete fires', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as MediaQueryList,
    );
    // Clear data attribute so the OS preference mock takes effect.
    delete document.documentElement.dataset.reduceMotion;
    const onComplete = vi.fn();
    render(
      <CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={onComplete} />,
    );
    // Result and caption visible immediately — same contract as the other games.
    expect(screen.getByText('CARA')).toBeInTheDocument();
    expect(screen.getByText('gana el duelo')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('CoinFlipAnimation — unknown face', () => {
  it('CFA.12 — a face outside CARA/CRUZ is reported, not silently read as tails', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <CoinFlipAnimation
        result={{ ...result('CARA'), winnerDisplay: 'CORONA' }}
        playerAddress="0x0"
        onComplete={vi.fn()}
      />,
    );

    // The coin still renders (never a blank screen), but the contract break is loud.
    expect(error).toHaveBeenCalled();
    expect(String(error.mock.calls[0]?.[0])).toContain('unknown_face');
    expect(String(error.mock.calls[0]?.[0])).toContain('CORONA');
    error.mockRestore();
  });
});

describe('CoinFlipAnimation — re-render stability', () => {
  it('CFA.10 — a re-render mid-animation does not restart the sequence', () => {
    const onComplete = vi.fn();
    const { rerender } = render(
      <CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={onComplete} />,
    );

    act(() => {
      vi.advanceTimersByTime(500);
    });

    // A parent re-render with the same props happens constantly (React Compiler,
    // context updates). With no dependency array on the choreography effect this
    // cleared the timers and re-scheduled them, pushing the flip 500 ms later.
    rerender(
      <CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={onComplete} />,
    );

    act(() => {
      vi.advanceTimersByTime(1_300); // t = 1800 ms from mount — before the flip
    });
    // Still spinning: a restart would have pushed the flip past this point either way,
    // so the pair of assertions pins "render is not a restart" rather than one number.
    expect(screen.getByTestId('coin-visual-stub')).toHaveAttribute('data-rotate-y', '0');

    act(() => {
      vi.advanceTimersByTime(300); // t = 2100 ms from mount
    });

    // The flip starts at 2000 ms from mount, not 2000 ms from the last render.
    expect(screen.getByTestId('coin-visual-stub')).toHaveAttribute('data-rotate-y', '1800');
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe('CoinFlipAnimation — face change mid-animation', () => {
  it('CFA.11 — a new result restarts the choreography from the top', () => {
    const onComplete = vi.fn();
    const { rerender } = render(
      <CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={onComplete} />,
    );

    act(() => {
      vi.advanceTimersByTime(2_500); // the flip is under way
    });
    expect(screen.getByTestId('coin-visual-stub')).toHaveAttribute('data-rotate-y', '1800');

    // A different result means a different face: the chain must start over instead
    // of finishing the old sequence and then jumping.
    rerender(
      <CoinFlipAnimation result={result('CRUZ')} playerAddress="0x0" onComplete={onComplete} />,
    );

    expect(screen.getByTestId('coin-visual-stub')).toHaveAttribute('data-rotate-y', '0');
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe('CoinFlipAnimation — cleanup', () => {
  it('CFA.8 — unmount before completion clears pending timers (no onComplete leak)', () => {
    const onComplete = vi.fn();
    const { unmount } = render(
      <CoinFlipAnimation result={result('CARA')} playerAddress="0x0" onComplete={onComplete} />,
    );
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });
});
