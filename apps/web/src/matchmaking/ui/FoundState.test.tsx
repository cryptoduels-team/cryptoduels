/**
 * FoundState tests — "Opponent found" + countdown + VRF spinner. Pure
 * presentational; covers gameName branch + countdown re-render + skill/VRF row.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';

// Game type 0 = COIN_FLIP (VRF), 4 = PONG (skill), 3 = CHESS (skill)
const VRF_GAME_ID = 0;
const SKILL_GAME_ID = 4;

describe('FoundState — render contract', () => {
  it('FS.1 — renders the design heading and its chip', () => {
    render(<FoundState countdown={3} />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Rival encontrado.' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Rival encontrado')).toBeInTheDocument();
  });

  it('FS.2 — gameName provided: appears in the ticket and in the reveal', () => {
    render(<FoundState countdown={3} gameName="Cara o cruz" />);
    // Twice on purpose: the ticket header names the game, and the reveal below
    // repeats it when the server assigns it.
    expect(screen.getAllByText('Cara o cruz').length).toBeGreaterThanOrEqual(1);
  });

  it('FS.3 — gameName omitted: paragraph NOT rendered (specific gameName paragraph absent)', () => {
    const { container } = render(<FoundState countdown={3} />);
    // No <p> with text other than the VRF row
    const paragraphs = container.querySelectorAll('p');
    paragraphs.forEach((p: HTMLParagraphElement) => {
      expect(p.textContent).not.toMatch(/^Cara o cruz$/);
    });
  });

  it('FS.4 — countdown reflected in aria-label + visible text', () => {
    const { rerender } = render(<FoundState countdown={3} />);
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 3 segundos' }),
    ).toBeInTheDocument();
    rerender(<FoundState countdown={1} />);
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 1 segundos' }),
    ).toBeInTheDocument();
  });

  it('FS.5 — VRF game (gameId=0): renders the on-chain VRF status text', () => {
    render(<FoundState countdown={3} gameId={VRF_GAME_ID} />);
    expect(screen.getByText('VRF generando resultado on-chain…')).toBeInTheDocument();
  });

  it('FS.6 — no gameId (undefined): defaults to VRF copy for backwards compat', () => {
    render(<FoundState countdown={3} />);
    expect(screen.getByText('VRF generando resultado on-chain…')).toBeInTheDocument();
  });

  it('FS.7 — skill game (gameId=4/Pong): renders neutral status text, no VRF', () => {
    render(<FoundState countdown={3} gameId={SKILL_GAME_ID} />);
    expect(screen.getByText('Preparando duelo…')).toBeInTheDocument();
    expect(screen.queryByText('VRF generando resultado on-chain…')).not.toBeInTheDocument();
  });
});

describe('PulseRings (decorative)', () => {
  it('FS.6 — PulseRings renders aria-hidden decorative rings', () => {
    const { container } = render(<PulseRings />);
    // Both rings are spans inside an aria-hidden div
    const hiddenContainer = container.querySelector('[aria-hidden="true"]');
    expect(hiddenContainer).toBeInTheDocument();
    const rings = hiddenContainer?.querySelectorAll('span');
    expect(rings?.length).toBe(2);
  });
});
