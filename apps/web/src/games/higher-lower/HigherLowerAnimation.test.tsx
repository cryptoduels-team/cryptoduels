/**
 * HigherLowerAnimation tests — 5-phase state machine (normal flow only).
 *
 * Normal: suspense(2s) → reveal-player(1.5s) → reveal-opponent(1.5s)
 *         → comparison(0.5s) → feedback(0.8s) ≈ 6.3s
 *
 * Strategy:
 *   - Stub NumberVisual to observe `value` + `isRevealed` + `comparison` per side.
 *   - Drive the state machine with vi.useFakeTimers + act(advanceTimersByTime).
 *   - Cover forceSkip via document.documentElement.dataset.reduceMotion.
 */

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/games/higher-lower/NumberVisual', () => ({
  NumberVisual: ({
    value,
    isRevealed,
    comparison,
  }: {
    value: number;
    isRevealed: boolean;
    comparison: 'idle' | 'winner' | 'dimmed';
  }) => (
    <div
      data-testid="number-visual-stub"
      data-value={value}
      data-revealed={isRevealed ? 'true' : 'false'}
      data-comparison={comparison}
    />
  ),
}));

import { HigherLowerAnimation } from '@/games/higher-lower/HigherLowerAnimation';

const result = (
  overrides: {
    winnerId?: string;
    loserId?: string;
    winnerDisplay?: string;
    loserDisplay?: string;
    isTie?: boolean;
  } = {},
) => ({
  winnerId: '0xwinner',
  loserId: '0xloser',
  winnerDisplay: '78',
  loserDisplay: '42',
  isTie: false,
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.dataset.reduceMotion = 'false';
});

afterEach(() => {
  vi.useRealTimers();
  delete document.documentElement.dataset.reduceMotion;
});

function bothVisuals() {
  // Order: [yours, opponent's] — `Tú` label is rendered first.
  return screen.getAllByTestId('number-visual-stub');
}

describe('HigherLowerAnimation — initial suspense phase', () => {
  it('HLA.1 — renders suspense text, neither number revealed, resolving aria-label', () => {
    render(
      <HigherLowerAnimation result={result()} playerAddress="0xwinner" onComplete={vi.fn()} />,
    );
    expect(screen.getByText('Resolviendo en cadena…')).toBeInTheDocument();
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-revealed', 'false');
    expect(opponent).toHaveAttribute('data-revealed', 'false');
    // Root section carries aria-live="assertive" + Resolviendo… aria-label
    expect(document.querySelector('section[data-game-animation]')).toHaveAttribute(
      'aria-label',
      'Resolviendo duelo...',
    );
  });
});

describe('HigherLowerAnimation — normal flow (no tie)', () => {
  it('HLA.2 — 2000ms → "Tu número…", self revealed, opponent still hidden', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '78', loserDisplay: '42' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText('Tu número…')).toBeInTheDocument();
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-revealed', 'true');
    expect(self).toHaveAttribute('data-value', '78');
    expect(opponent).toHaveAttribute('data-revealed', 'false');
  });

  it('HLA.3 — 3500ms → "Número del oponente…", both revealed', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '78', loserDisplay: '42' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    expect(screen.getByText('Número del oponente…')).toBeInTheDocument();
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-revealed', 'true');
    expect(opponent).toHaveAttribute('data-revealed', 'true');
    expect(opponent).toHaveAttribute('data-value', '42');
  });

  it('HLA.4 — 5000ms → comparison: aria-label final, winner/dimmed split per isPlayerWinner', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '78', loserDisplay: '42' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(document.querySelector('section[data-game-animation]')).toHaveAttribute(
      'aria-label',
      'Resultado: Tú 78 — Oponente 42',
    );
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-comparison', 'winner');
    expect(opponent).toHaveAttribute('data-comparison', 'dimmed');
  });

  it('HLA.5 — 5500ms → feedback: player wins message + glow text', () => {
    render(
      <HigherLowerAnimation result={result()} playerAddress="0xwinner" onComplete={vi.fn()} />,
    );
    act(() => {
      vi.advanceTimersByTime(5500);
    });
    expect(screen.getByText('¡Has ganado el duelo!')).toBeInTheDocument();
  });

  it('HLA.6 — opponent wins: aria-label maps myValue=loserValue, opponentValue=winnerValue', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '90', loserDisplay: '12' })}
        playerAddress="0xloser"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    // Player is the loser → my value 12, opponent 90.
    expect(document.querySelector('section[data-game-animation]')).toHaveAttribute(
      'aria-label',
      'Resultado: Tú 12 — Oponente 90',
    );
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-comparison', 'dimmed');
    expect(opponent).toHaveAttribute('data-comparison', 'winner');
  });

  it('HLA.7 — opponent wins feedback shows lose copy', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '90', loserDisplay: '12' })}
        playerAddress="0xloser"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5500);
    });
    expect(screen.getByText('Has perdido el duelo')).toBeInTheDocument();
  });

  it('HLA.8 — onComplete fires by 6300ms (full sequence)', () => {
    const onComplete = vi.fn();
    render(
      <HigherLowerAnimation result={result()} playerAddress="0xwinner" onComplete={onComplete} />,
    );
    expect(onComplete).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(6300);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('HigherLowerAnimation — prefers-reduced-motion', () => {
  it('HLA.21 — prefers-reduced-motion: reduce: jumps to feedback, onComplete after 500ms', () => {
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
      <HigherLowerAnimation result={result()} playerAddress="0xwinner" onComplete={onComplete} />,
    );
    // Immediate feedback — no timeline execution.
    expect(screen.getByText('¡Has ganado el duelo!')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('HigherLowerAnimation — forceSkip path', () => {
  it('HLA.17 — data-reduce-motion="true": jumps to feedback, onComplete after 500ms', () => {
    document.documentElement.dataset.reduceMotion = 'true';
    const onComplete = vi.fn();
    render(
      <HigherLowerAnimation result={result()} playerAddress="0xwinner" onComplete={onComplete} />,
    );
    // Initial render is already at feedback phase — winner message present.
    expect(screen.getByText('¡Has ganado el duelo!')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('HigherLowerAnimation — cleanup', () => {
  it('HLA.18 — unmount before completion clears all pending timers (no onComplete leak)', () => {
    const onComplete = vi.fn();
    const { unmount } = render(
      <HigherLowerAnimation result={result()} playerAddress="0xwinner" onComplete={onComplete} />,
    );
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(15000);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe('HigherLowerAnimation — case-insensitive winnerId/playerAddress compare', () => {
  it('HLA.19 — checksummed winnerId vs lowercase playerAddress: player wins', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '78', loserDisplay: '42', winnerId: '0xWinner' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    const [self, _opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-comparison', 'winner');
  });

  it('HLA.20 — lowercase winnerId vs checksummed playerAddress: player wins', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '78', loserDisplay: '42', winnerId: '0xwinner' })}
        playerAddress="0xWinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    const [self] = bothVisuals();
    expect(self).toHaveAttribute('data-comparison', 'winner');
  });
});
