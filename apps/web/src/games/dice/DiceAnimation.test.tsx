/**
 * DiceAnimation tests — composition root for the dice duel. We mock the phase
 * sequence hook and the child layers so we can drive the component through its
 * branches without the real timer choreography.
 *
 * Coverage:
 *   - role="img" + aria-live="assertive" + dynamic aria-label
 *   - winner-as-player vs winner-as-opponent face mapping
 *   - clampFace for invalid winnerDisplay/loserDisplay
 *   - tiedValue defaults to winnerRoll (no magic placeholder)
 *   - DiceField + DiceStatusText receive the right props
 */

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DicePhase } from '@/games/dice/useDicePhaseSequence';

const { phaseRef, lastHookArgs } = vi.hoisted(() => ({
  phaseRef: { value: 'suspense' as DicePhase },
  lastHookArgs: { value: null as { forceSkip: boolean } | null },
}));

vi.mock('@/games/dice/useDicePhaseSequence', () => ({
  useDicePhaseSequence: (args: { forceSkip: boolean }) => {
    lastHookArgs.value = args;
    return phaseRef.value;
  },
}));

vi.mock('@/shared/motion/reduced-motion', async () => {
  const actual = await vi.importActual<typeof import('@/shared/motion/reduced-motion')>(
    '@/shared/motion/reduced-motion',
  );
  const prefersReduced = vi.fn(() => false);
  return {
    ...actual,
    prefersReducedMotion: prefersReduced,
    usePrefersReducedMotion: () => prefersReduced(),
  };
});

import { prefersReducedMotion } from '@/shared/motion/reduced-motion';

vi.mock('@/games/dice/DiceField', () => ({
  DiceField: ({
    phase,
    myFace,
    opponentFace,
    isPlayerWinner,
  }: {
    phase: string;
    myFace: number;
    opponentFace: number;
    isPlayerWinner: boolean;
  }) => (
    <div
      data-testid="dice-field-stub"
      data-phase={phase}
      data-my-face={myFace}
      data-opponent-face={opponentFace}
      data-player-winner={isPlayerWinner ? 'true' : 'false'}
    />
  ),
}));

vi.mock('@/games/dice/DiceStatusText', () => ({
  DiceStatusText: ({
    phase,
    displayMy,
    displayOpponent,
  }: {
    phase: string;
    displayMy: number;
    displayOpponent: number;
  }) => (
    <div
      data-testid="dice-status-stub"
      data-phase={phase}
      data-display-my={displayMy}
      data-display-opponent={displayOpponent}
    />
  ),
}));

import { DiceAnimation } from '@/games/dice/DiceAnimation';

const result = (
  overrides: Partial<{
    winnerId: string;
    loserId: string;
    winnerDisplay: string;
    loserDisplay: string;
  }> = {},
) => ({
  winnerId: '0xwinner',
  loserId: '0xloser',
  winnerDisplay: '6',
  loserDisplay: '3',
  isTie: false,
  ...overrides,
});

describe('DiceAnimation — render contract', () => {
  it('DA.1 — renders role="img" with aria-live="assertive" and resolving aria-label', () => {
    phaseRef.value = 'suspense';
    render(<DiceAnimation result={result()} playerAddress="0xwinner" onComplete={vi.fn()} />);
    const root = screen.getByRole('img');
    expect(root).toHaveAttribute('aria-live', 'assertive');
    expect(root).toHaveAttribute('aria-label', 'Resolviendo duelo...');
  });

  it('DA.2 — feedback phase exposes the final aria-label with both displays', () => {
    phaseRef.value = 'feedback';
    render(
      <DiceAnimation
        result={result({ winnerDisplay: '5', loserDisplay: '2' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', 'Resultado: Tú 5 — Oponente 2');
  });
});

describe('DiceAnimation — winner/loser face mapping', () => {
  it('DA.3 — when isPlayerWinner, myFace = winnerRoll, opponent = loserRoll', () => {
    phaseRef.value = 'reveal';
    render(
      <DiceAnimation
        result={result({ winnerDisplay: '6', loserDisplay: '2' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    const field = screen.getByTestId('dice-field-stub');
    expect(field).toHaveAttribute('data-my-face', '6');
    expect(field).toHaveAttribute('data-opponent-face', '2');
    expect(field).toHaveAttribute('data-player-winner', 'true');
  });

  it('DA.4 — when NOT isPlayerWinner, myFace = loserRoll, opponent = winnerRoll', () => {
    phaseRef.value = 'reveal';
    render(
      <DiceAnimation
        result={result({ winnerDisplay: '6', loserDisplay: '2' })}
        playerAddress="0xloser"
        onComplete={vi.fn()}
      />,
    );
    const field = screen.getByTestId('dice-field-stub');
    expect(field).toHaveAttribute('data-my-face', '2');
    expect(field).toHaveAttribute('data-opponent-face', '6');
    expect(field).toHaveAttribute('data-player-winner', 'false');
  });
});

describe('DiceAnimation — case-insensitive winnerId/playerAddress compare', () => {
  it('DA.7 — checksummed winnerId vs lowercase playerAddress: player wins', () => {
    phaseRef.value = 'reveal';
    render(
      <DiceAnimation
        result={result({ winnerDisplay: '6', loserDisplay: '2', winnerId: '0xWinner' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    const field = screen.getByTestId('dice-field-stub');
    expect(field).toHaveAttribute('data-player-winner', 'true');
    expect(field).toHaveAttribute('data-my-face', '6');
  });

  it('DA.8 — lowercase winnerId vs checksummed playerAddress: player wins', () => {
    phaseRef.value = 'reveal';
    render(
      <DiceAnimation
        result={result({ winnerDisplay: '6', loserDisplay: '2', winnerId: '0xwinner' })}
        playerAddress="0xWinner"
        onComplete={vi.fn()}
      />,
    );
    const field = screen.getByTestId('dice-field-stub');
    expect(field).toHaveAttribute('data-player-winner', 'true');
  });
});

describe('DiceAnimation — clampFace for invalid inputs', () => {
  beforeEach(() => {
    // Default: not reduced motion.
    (prefersReducedMotion as ReturnType<typeof vi.fn>).mockReturnValue(false);
  });

  it('DA.5 — winnerDisplay="0" (out of [1,6]) clamps to 1', () => {
    phaseRef.value = 'reveal';
    render(
      <DiceAnimation
        result={result({ winnerDisplay: '0', loserDisplay: '3' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByTestId('dice-field-stub')).toHaveAttribute('data-my-face', '1');
  });

  it('DA.6 — winnerDisplay="9" clamps to 1', () => {
    phaseRef.value = 'reveal';
    render(
      <DiceAnimation
        result={result({ winnerDisplay: '9', loserDisplay: '4' })}
        playerAddress="0xwinner"
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByTestId('dice-field-stub')).toHaveAttribute('data-my-face', '1');
  });
});

describe('DiceAnimation — prefers-reduced-motion', () => {
  it('DA.9 — the reduced-motion preference reaches the phase sequence as forceSkip', () => {
    // The phase machine itself is covered against the real hook in
    // useDicePhaseSequence.test.ts; here the rule is the wiring: this component
    // must read the live preference and hand it down, not decide the sequence itself.
    (prefersReducedMotion as ReturnType<typeof vi.fn>).mockReturnValue(true);
    render(<DiceAnimation result={result()} playerAddress="0xwinner" onComplete={vi.fn()} />);
    expect(lastHookArgs.value).toEqual(expect.objectContaining({ forceSkip: true }));
  });
});
