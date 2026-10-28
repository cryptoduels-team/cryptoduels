/**
 * HeroTicket — static product illustration for the landing hero.
 *
 * All values are mockup data (RNS names, scores) that look like design
 * mockups. Never wired to live values.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HeroTicket } from '@/landing/HeroTicket';

describe('HeroTicket', () => {
  it('HT.1 — renders game name "DADOS"', () => {
    render(<HeroTicket />);
    expect(screen.getByText('DADOS')).toBeInTheDocument();
  });

  it('HT.2 — renders tier chip "TIER $5"', () => {
    render(<HeroTicket />);
    expect(screen.getByText('TIER $5')).toBeInTheDocument();
  });

  it('HT.3 — renders resolved status pill', () => {
    render(<HeroTicket />);
    expect(screen.getByText('RESUELTO')).toBeInTheDocument();
  });

  it('HT.4 — renders both player mock names', () => {
    render(<HeroTicket />);
    expect(screen.getByText('kaito.ron')).toBeInTheDocument();
    expect(screen.getByText('sin-nombre')).toBeInTheDocument();
  });

  it('HT.5 — renders scores 5 and 3', () => {
    render(<HeroTicket />);
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('HT.6 — renders escrow pot label and amount', () => {
    render(<HeroTicket />);
    expect(screen.getByText('BOTE EN ESCROW')).toBeInTheDocument();
    expect(screen.getByText('10,00 USDC')).toBeInTheDocument();
  });

  it('HT.7 — renders winner prize label and amount', () => {
    render(<HeroTicket />);
    expect(screen.getByText('EL GANADOR RECIBE')).toBeInTheDocument();
    expect(screen.getByText('+9,60 USDC')).toBeInTheDocument();
  });

  it('HT.8 — is marked aria-hidden (static illustration)', () => {
    const { container } = render(<HeroTicket />);
    const root = container.firstChild as HTMLElement;
    expect(root.getAttribute('aria-hidden')).toBe('true');
  });
});
