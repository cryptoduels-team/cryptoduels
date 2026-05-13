/**
 * DiceField tests — two-dice presentational layout. We stub DiceVisual so we
 * can observe the props each die receives across phase transitions.
 *
 * Coverage:
 *   - suspense → pulse-ring + both dice rolling
 *   - reroll-tumble → both dice rolling, no pulse-ring
 *   - reveal → neither rolling
 *   - feedback + isPlayerWinner=true → left scale 1.1 / right scale 0.95 + opponent dimmed
 *   - feedback + isPlayerWinner=false → left scale 0.95 / right scale 1.1 + self dimmed
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/games/dice/DiceVisual', () => ({
  DiceVisual: ({
    face,
    isRolling,
    isDimmed,
  }: {
    face: number;
    isRolling?: boolean;
    isDimmed?: boolean;
  }) => (
    <div
      data-testid={`dice-visual-stub`}
      data-face={face}
      data-rolling={isRolling ? 'true' : 'false'}
      data-dimmed={isDimmed ? 'true' : 'false'}
    />
  ),
}));

// eslint-disable-next-line import/order
import { DiceField } from '@/games/dice/DiceField';

describe('DiceField — suspense phase', () => {
  it('DF.1 — renders pulse-ring + both dice with isRolling=true', () => {
    const { container } = render(
      <DiceField phase="suspense" myFace={1} opponentFace={2} isPlayerWinner={false} />,
    );
    const dice = screen.getAllByTestId('dice-visual-stub');
    expect(dice).toHaveLength(2);
    expect(dice[0]).toHaveAttribute('data-rolling', 'true');
    expect(dice[1]).toHaveAttribute('data-rolling', 'true');
    // Pulse ring lives in the AnimatePresence — assert via inline style border.
    const ringCandidate = Array.from(container.querySelectorAll('div')).find((el) =>
      (el as HTMLElement).style.border?.includes('--accent-border-translucent'),
    );
    expect(ringCandidate).toBeTruthy();
  });
});

describe('DiceField — reroll-tumble phase', () => {
  it('DF.2 — dice rolling, no pulse-ring', () => {
    const { container } = render(
      <DiceField phase="reroll-tumble" myFace={3} opponentFace={4} isPlayerWinner={false} />,
    );
    const dice = screen.getAllByTestId('dice-visual-stub');
    expect(dice[0]).toHaveAttribute('data-rolling', 'true');
    expect(dice[1]).toHaveAttribute('data-rolling', 'true');
    const ringCandidate = Array.from(container.querySelectorAll('div')).find((el) =>
      (el as HTMLElement).style.border?.includes('--accent-border-translucent'),
    );
    expect(ringCandidate).toBeFalsy();
  });
});

describe('DiceField — reveal phase (dice come to rest)', () => {
  it('DF.3 — neither die is rolling', () => {
    render(<DiceField phase="reveal" myFace={5} opponentFace={2} isPlayerWinner={true} />);
    const dice = screen.getAllByTestId('dice-visual-stub');
    expect(dice[0]).toHaveAttribute('data-rolling', 'false');
    expect(dice[1]).toHaveAttribute('data-rolling', 'false');
  });
});

describe('DiceField — feedback phase scaling', () => {
  it('DF.4 — isPlayerWinner=true: self perspective scale 1.1, opponent scale 0.95 + dimmed', () => {
    const { container } = render(
      <DiceField phase="feedback" myFace={6} opponentFace={1} isPlayerWinner={true} />,
    );
    // The two perspective wrappers are the direct parents of the dice stubs.
    const dice = screen.getAllByTestId('dice-visual-stub');
    const selfWrapper = dice[0].parentElement as HTMLElement;
    const opponentWrapper = dice[1].parentElement as HTMLElement;
    expect(selfWrapper.style.transform).toBe('scale(1.1)');
    expect(opponentWrapper.style.transform).toBe('scale(0.95)');
    // Opponent is dimmed because player is winner.
    expect(dice[0]).toHaveAttribute('data-dimmed', 'false');
    expect(dice[1]).toHaveAttribute('data-dimmed', 'true');
    // Glow halo present.
    expect(container.querySelector('[style*="dice-glow-win"]')).toBeTruthy();
  });

  it('DF.5 — isPlayerWinner=false: self scale 0.95, opponent scale 1.1, NO opponent dim', () => {
    render(<DiceField phase="feedback" myFace={2} opponentFace={5} isPlayerWinner={false} />);
    const dice = screen.getAllByTestId('dice-visual-stub');
    const selfWrapper = dice[0].parentElement as HTMLElement;
    const opponentWrapper = dice[1].parentElement as HTMLElement;
    expect(selfWrapper.style.transform).toBe('scale(0.95)');
    expect(opponentWrapper.style.transform).toBe('scale(1.1)');
    expect(dice[1]).toHaveAttribute('data-dimmed', 'false');
  });
});
