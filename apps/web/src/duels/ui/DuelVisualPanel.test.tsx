/**
 * DuelVisualPanel — the visual half of the resolving screen (frame 04).
 *
 * The rules this pins, in risk order:
 *   1. Seed bars never fake data: a pending round shows neutral slots, and the
 *      brand colour appears only for bars the app can actually vouch for.
 *   2. The panel carries the design's structure: eyebrow, title, explanation,
 *      the game's visuals and the seed scale.
 *   3. The scale is decorative and hidden from assistive tech; the caption
 *      carries the meaning.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DuelDie, DuelVisualPanel } from './DuelVisualPanel';

const base = {
  eyebrow: 'RESOLUCIÓN ON-CHAIN',
  title: 'Esperando la aleatoriedad.',
  explanation: 'Ronin VRF firma la semilla y el contrato calcula las tiradas.',
  seedLabel: 'SEMILLA VRF · PENDIENTE DE CALLBACK',
};

describe('DuelVisualPanel', () => {
  it('DVP.1 — renders the eyebrow, title and explanation', () => {
    render(<DuelVisualPanel {...base} />);

    expect(screen.getByText('RESOLUCIÓN ON-CHAIN')).toBeInTheDocument();
    expect(screen.getByText('Esperando la aleatoriedad.')).toBeInTheDocument();
    expect(screen.getByText(/Ronin VRF firma la semilla/)).toBeInTheDocument();
  });

  it('DVP.2 — shows the seed caption', () => {
    render(<DuelVisualPanel {...base} />);

    expect(screen.getByText('SEMILLA VRF · PENDIENTE DE CALLBACK')).toBeInTheDocument();
  });

  it('DVP.3 — a pending round fills no bars', () => {
    const { container } = render(<DuelVisualPanel {...base} />);

    expect(container.querySelectorAll('.bg-accent.flex-1')).toHaveLength(0);
  });

  it('DVP.4 — fills exactly the bars it is told to fill', () => {
    const { container } = render(<DuelVisualPanel {...base} seedFilled={10} />);

    expect(container.querySelectorAll('.bg-accent.flex-1')).toHaveLength(10);
  });

  it('DVP.5 — clamps a seed count outside the scale', () => {
    const { container, rerender } = render(<DuelVisualPanel {...base} seedFilled={99} />);
    expect(container.querySelectorAll('.bg-accent.flex-1')).toHaveLength(32);

    rerender(<DuelVisualPanel {...base} seedFilled={-5} />);
    expect(container.querySelectorAll('.bg-accent.flex-1')).toHaveLength(0);
  });

  it('DVP.6 — renders whatever visuals it is given', () => {
    render(
      <DuelVisualPanel {...base}>
        <DuelDie />
        <DuelDie />
      </DuelVisualPanel>,
    );

    expect(screen.getAllByText('?')).toHaveLength(2);
  });
});

describe('DuelDie', () => {
  it('DD.1 — shows a placeholder until the face is revealed', () => {
    render(<DuelDie />);
    expect(screen.getByText('?')).toBeInTheDocument();
  });

  it('DD.2 — shows the value it is given', () => {
    render(<DuelDie value={5} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });
});
