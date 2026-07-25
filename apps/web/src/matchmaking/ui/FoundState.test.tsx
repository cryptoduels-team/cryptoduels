/**
 * FoundState tests — "Opponent found" + countdown + VRF spinner. Pure
 * presentational; covers isBot fork (bot label vs opponent) + gameName branch
 * + countdown re-render.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';

describe('FoundState — render contract', () => {
  it('FS.1 — isBot=false: renders "¡Oponente encontrado!" heading', () => {
    render(<FoundState countdown={3} />);
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
  });

  it('FS.2 — isBot=true: renders "¡Bot encontrado!" heading', () => {
    render(<FoundState countdown={3} isBot />);
    expect(screen.getByRole('heading', { level: 2, name: '¡Bot encontrado!' })).toBeInTheDocument();
  });

  it('FS.3 — gameName provided: renders gameName paragraph', () => {
    render(<FoundState countdown={3} gameName="Cara o cruz" />);
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
  });

  it('FS.4 — gameName omitted: paragraph NOT rendered (specific gameName paragraph absent)', () => {
    const { container } = render(<FoundState countdown={3} />);
    // No <p> with text other than the VRF row
    const paragraphs = container.querySelectorAll('p');
    paragraphs.forEach((p: HTMLParagraphElement) => {
      expect(p.textContent).not.toMatch(/^Cara o cruz$/);
    });
  });

  it('FS.5 — countdown reflected in aria-label + visible text', () => {
    const { rerender } = render(<FoundState countdown={3} />);
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 3 segundos' }),
    ).toBeInTheDocument();
    rerender(<FoundState countdown={1} />);
    expect(
      screen.getByRole('status', { name: 'El duelo comienza en 1 segundos' }),
    ).toBeInTheDocument();
  });

  it('FS.6 — VRF row renders the on-chain status text', () => {
    render(<FoundState countdown={3} />);
    expect(screen.getByText('VRF generando resultado on-chain…')).toBeInTheDocument();
  });
});

describe('PulseRings (decorative)', () => {
  it('FS.7 — PulseRings renders aria-hidden decorative rings', () => {
    const { container } = render(<PulseRings />);
    // Both rings are spans inside an aria-hidden div
    const hiddenContainer = container.querySelector('[aria-hidden="true"]');
    expect(hiddenContainer).toBeInTheDocument();
    const rings = hiddenContainer?.querySelectorAll('span');
    expect(rings?.length).toBe(2);
  });
});
