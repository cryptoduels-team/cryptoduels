/**
 * StatusFeedback is shared by Dice, Higher/Lower and Rock-Paper-Scissors, and it
 * had no test of its own: the parent animation tests could pass while this
 * component rendered nothing. It renders exactly two things — the score the
 * caller passes and the caption it is given — so that is what is pinned here.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusFeedback } from '@/games/shared/StatusFeedback';

describe('StatusFeedback', () => {
  it('SF.1 — renders the caption and the score it is given', () => {
    render(
      <StatusFeedback caption="¡Has ganado el duelo!">
        <span>7 vs 3</span>
      </StatusFeedback>,
    );

    expect(screen.getByText('¡Has ganado el duelo!')).toBeInTheDocument();
    expect(screen.getByText('7 vs 3')).toBeInTheDocument();
  });

  it('SF.2 — a caption that is not the win copy is rendered as given', () => {
    render(
      <StatusFeedback caption="gana el duelo">
        <span>2 vs 5</span>
      </StatusFeedback>,
    );

    expect(screen.getByText('gana el duelo')).toBeInTheDocument();
  });
});
