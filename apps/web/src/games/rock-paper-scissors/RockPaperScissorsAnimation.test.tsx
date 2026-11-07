/**
 * RockPaperScissorsAnimation tests — winner/loser mapping via case-insensitive
 * address comparison.
 *
 * We mock RockPaperScissorsVisual to observe `comparison` per side, which
 * encodes whether the player is the winner ('winner') or the loser ('dimmed').
 *
 * The component uses real timers (useMountEffect), so we drive it with
 * fake-timers to reach the comparison/feedback phase where comparison
 * stops being 'idle'.
 *
 * Coverage:
 *   - player-wins with mixed-case addresses (the bug scenario)
 *   - player-loses with mixed-case addresses
 */

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/games/rock-paper-scissors/RockPaperScissorsVisual', () => ({
  RockPaperScissorsVisual: ({
    comparison,
  }: {
    elementIndex: number;
    isRevealed: boolean;
    comparison?: 'idle' | 'winner' | 'dimmed';
  }) => <div data-testid="rps-visual-stub" data-comparison={comparison ?? 'idle'} />,
}));

import { RockPaperScissorsAnimation } from '@/games/rock-paper-scissors/RockPaperScissorsAnimation';

const result = (
  overrides: {
    winnerId?: string;
    loserId?: string;
    winnerDisplay?: string;
    loserDisplay?: string;
  } = {},
) => ({
  winnerId: '0xwinner',
  loserId: '0xloser',
  winnerDisplay: 'Piedra',
  loserDisplay: 'Tijera',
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
  return screen.getAllByTestId('rps-visual-stub');
}

describe('RockPaperScissorsAnimation — case-insensitive address compare', () => {
  it('RPS.1 — checksummed winnerId vs lowercase playerAddress: player wins', () => {
    render(
      <RockPaperScissorsAnimation
        result={result({ winnerId: '0xWinner' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    const visuals = bothVisuals();
    const [self, opponent] = visuals;
    expect(self).toHaveAttribute('data-comparison', 'winner');
    expect(opponent).toHaveAttribute('data-comparison', 'dimmed');
  });

  it('RPS.2 — lowercase winnerId vs checksummed playerAddress: player wins', () => {
    render(
      <RockPaperScissorsAnimation
        result={result({ winnerId: '0xwinner' })}
        playerAddress="0xWinner"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    const visuals = bothVisuals();
    const [self] = visuals;
    expect(self).toHaveAttribute('data-comparison', 'winner');
  });

  it('RPS.3 — lowercase winnerId vs checksummed playerAddress: player loses', () => {
    render(
      <RockPaperScissorsAnimation
        result={result({ winnerId: '0xWinner' })}
        playerAddress="0xloser"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    const visuals = bothVisuals();
    const [self] = visuals;
    expect(self).toHaveAttribute('data-comparison', 'dimmed');
  });

  it('RPS.4 — mixed case: 0xplayEr === 0xPlAyEr', () => {
    render(
      <RockPaperScissorsAnimation
        result={result({ winnerId: '0xplayEr' })}
        playerAddress="0xPlAyEr"
        onComplete={vi.fn()}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    const visuals = bothVisuals();
    const [self] = visuals;
    expect(self).toHaveAttribute('data-comparison', 'winner');
  });
});

describe('RockPaperScissorsAnimation — prefers-reduced-motion', () => {
  it('RPS.5 — prefers-reduced-motion: reduce jumps to feedback, onComplete after 500ms', () => {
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
      <RockPaperScissorsAnimation
        result={result()}
        playerAddress="0xwinner"
        onComplete={onComplete}
      />,
    );
    // Immediate feedback — no timeline execution.
    expect(screen.getByText('¡Has ganado el duelo!')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('RPS.6 — data-reduce-motion="true" jumps to feedback even if the OS allows motion', () => {
    // The explicit override must win over a system preference that says "animate".
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as MediaQueryList,
    );
    document.documentElement.dataset.reduceMotion = 'true';
    const onComplete = vi.fn();
    render(
      <RockPaperScissorsAnimation
        result={result()}
        playerAddress="0xwinner"
        onComplete={onComplete}
      />,
    );

    expect(screen.getByText('¡Has ganado el duelo!')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
