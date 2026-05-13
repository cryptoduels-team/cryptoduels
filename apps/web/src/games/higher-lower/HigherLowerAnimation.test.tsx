/**
 * HigherLowerAnimation tests — 9-phase state machine, two flows.
 *
 * Normal: suspense(2s) → reveal-player(1.5s) → reveal-opponent(1.5s)
 *         → comparison(0.5s) → feedback(0.8s) ≈ 6.3s
 * Tie:    same prefix + tied-reveal(1s) + tie-text(0.5s)
 *         + reroll-scramble(1.5s) + reroll-reveal(1s) ≈ 9.8s
 *
 * Strategy:
 *   - Stub NumberVisual to observe `value` + `isRevealed` + `comparison` per side.
 *   - Drive the state machine with vi.useFakeTimers + act(advanceTimersByTime).
 *   - Cover invalid-display guards (structured console.error logs).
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

// eslint-disable-next-line import/order
import { HigherLowerAnimation } from '@/games/higher-lower/HigherLowerAnimation';

const result = (overrides: {
  winnerId?: string;
  loserId?: string;
  winnerDisplay?: string;
  loserDisplay?: string;
  isTie?: boolean;
} = {}) => ({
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
      <HigherLowerAnimation
        result={result()}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByText('Resolviendo en cadena…')).toBeInTheDocument();
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-revealed', 'false');
    expect(opponent).toHaveAttribute('data-revealed', 'false');
    // Root section carries aria-live="assertive" + Resolviendo… aria-label
    expect(
      document.querySelector('section[data-game-animation]'),
    ).toHaveAttribute('aria-label', 'Resolviendo duelo...');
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
    expect(
      document.querySelector('section[data-game-animation]'),
    ).toHaveAttribute('aria-label', 'Resultado: Tú 78 — Oponente 42');
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-comparison', 'winner');
    expect(opponent).toHaveAttribute('data-comparison', 'dimmed');
  });

  it('HLA.5 — 5500ms → feedback: player wins message + glow text', () => {
    render(
      <HigherLowerAnimation
        result={result()}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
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
    expect(
      document.querySelector('section[data-game-animation]'),
    ).toHaveAttribute('aria-label', 'Resultado: Tú 12 — Oponente 90');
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

describe('HigherLowerAnimation — tie flow', () => {
  it('HLA.9 — 4500ms in tie flow → tied-reveal: status shows "X vs X" with tiedValue', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '55', loserDisplay: '55', isTie: true })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    // 2000 (reveal-player) + 1500 (reveal-opponent) + 1000 (tied-reveal) = 4500
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(screen.getByText('55 vs 55')).toBeInTheDocument();
  });

  it('HLA.10 — tie-text phase renders "¡Empate! Sacando de nuevo…"', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '55', loserDisplay: '55', isTie: true })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    // up to tie-text: 2000 + 1500 + 1000 + 1000 = 5500
    act(() => {
      vi.advanceTimersByTime(5500);
    });
    expect(screen.getByText('¡Empate! Sacando de nuevo…')).toBeInTheDocument();
  });

  it('HLA.11 — reroll-scramble: both numbers hidden again', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '55', loserDisplay: '55', isTie: true })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    // up to reroll-scramble: 2000 + 1500 + 1000 + 1000 + 500 = 6000
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.getByText('Desempate…')).toBeInTheDocument();
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-revealed', 'false');
    expect(opponent).toHaveAttribute('data-revealed', 'false');
  });

  it('HLA.12 — reroll-reveal with isPlayerWinner=true: 99 vs 1 displayed', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '55', loserDisplay: '55', isTie: true })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    // up to reroll-reveal: 6000 + 1500 = 7500
    act(() => {
      vi.advanceTimersByTime(7500);
    });
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-value', '99');
    expect(opponent).toHaveAttribute('data-value', '1');
  });

  it('HLA.13 — reroll-reveal with isPlayerWinner=false: 1 vs 99 displayed', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '55', loserDisplay: '55', isTie: true })}
        playerAddress="0xloser"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(7500);
    });
    const [self, opponent] = bothVisuals();
    expect(self).toHaveAttribute('data-value', '1');
    expect(opponent).toHaveAttribute('data-value', '99');
  });

  it('HLA.14 — tie flow onComplete fires by 9800ms', () => {
    const onComplete = vi.fn();
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '55', loserDisplay: '55', isTie: true })}
        playerAddress="0xwinner"
        onComplete={onComplete}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(9800);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('HigherLowerAnimation — invalid display guards', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('HLA.15 — winnerDisplay="0" logs structured error and clamps to 50', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '0', loserDisplay: '42' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const [self] = bothVisuals();
    expect(self).toHaveAttribute('data-value', '50');
    const payload = JSON.parse(errorSpy.mock.calls[0][0] as string);
    expect(payload).toMatchObject({
      action: 'HigherLowerAnimation',
      error: 'invalid_winner_display',
      raw: '0',
    });
  });

  it('HLA.16 — loserDisplay="200" logs structured error and clamps to 25', () => {
    render(
      <HigherLowerAnimation
        result={result({ winnerDisplay: '78', loserDisplay: '200' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(3500);
    });
    const [, opponent] = bothVisuals();
    expect(opponent).toHaveAttribute('data-value', '25');
    const payload = JSON.parse(errorSpy.mock.calls[0][0] as string);
    expect(payload).toMatchObject({
      action: 'HigherLowerAnimation',
      error: 'invalid_loser_display',
      raw: '200',
    });
  });
});

describe('HigherLowerAnimation — forceSkip path', () => {
  it('HLA.17 — data-reduce-motion="true": jumps to feedback, onComplete after 500ms', () => {
    document.documentElement.dataset.reduceMotion = 'true';
    const onComplete = vi.fn();
    render(
      <HigherLowerAnimation
        result={result()}
        playerAddress="0xwinner"
        onComplete={onComplete}
      />,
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
      <HigherLowerAnimation
        result={result()}
        playerAddress="0xwinner"
        onComplete={onComplete}
      />,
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
