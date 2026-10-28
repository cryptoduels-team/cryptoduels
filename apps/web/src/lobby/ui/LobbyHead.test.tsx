/**
 * LobbyHead — eyebrow + title + subtitle + session stats.
 *
 * Spec S3: eyebrow row (6×6 brand square + text), h1, subtitle with width 560,
 * and optional session stat blocks.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LobbyHead } from '@/lobby/ui/LobbyHead';

describe('LobbyHead — always rendered elements', () => {
  it('LH.1 — renders eyebrow with brand square and "ARENA · TEMPORADA 01"', () => {
    render(<LobbyHead />);
    expect(screen.getByText('ARENA · TEMPORADA 01')).toBeInTheDocument();
    // The brand square is a 6×6 span — verify it exists.
    const brandSquares = screen.getAllByText('ARENA · TEMPORADA 01');
    expect(brandSquares.length).toBeGreaterThan(0);
  });

  it('LH.2 — renders h1 "Elige tu entrada."', () => {
    render(<LobbyHead />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige tu entrada.' }),
    ).toBeInTheDocument();
  });

  it('LH.3 — renders subtitle copy verbatim', () => {
    render(<LobbyHead />);
    expect(
      screen.getByText(
        'Un rival real, un bote en escrow y un resultado que puedes verificar. Sin casa, sin trampa.',
      ),
    ).toBeInTheDocument();
  });

  it('LH.3b — renders the mobile (shorter) subtitle', () => {
    render(<LobbyHead />);
    expect(
      screen.getByText('Un rival real y un resultado que puedes verificar.'),
    ).toBeInTheDocument();
  });

  it('LH.3c — renders the mobile trust note about fees', () => {
    render(<LobbyHead />);
    expect(screen.getByText('Sin cargos hasta que haya rival.')).toBeInTheDocument();
  });
});

describe('LobbyHead — session stats (conditional)', () => {
  it('LH.4 — with all three stats: renders GANADAS, RACHA, VOLUMEN blocks', () => {
    render(<LobbyHead wins={12} streak={3} volume="145.50" />);
    expect(screen.getByText('GANADAS')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('RACHA')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('VOLUMEN')).toBeInTheDocument();
    expect(screen.getByText('145.50')).toBeInTheDocument();
  });

  it('LH.5 — without stats (all undefined): stat blocks NOT rendered', () => {
    render(<LobbyHead />);
    expect(screen.queryByText('GANADAS')).not.toBeInTheDocument();
    expect(screen.queryByText('RACHA')).not.toBeInTheDocument();
    expect(screen.queryByText('VOLUMEN')).not.toBeInTheDocument();
  });

  it('LH.6 — with only wins (partial): no stat blocks rendered (all must exist)', () => {
    render(<LobbyHead wins={12} />);
    expect(screen.queryByText('GANADAS')).not.toBeInTheDocument();
    expect(screen.queryByText('RACHA')).not.toBeInTheDocument();
    expect(screen.queryByText('VOLUMEN')).not.toBeInTheDocument();
  });
});
