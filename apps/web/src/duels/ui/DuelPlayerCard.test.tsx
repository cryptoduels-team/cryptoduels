/**
 * DuelPlayerCard — variant-driven rendering: resolving/winner/loser/draw +
 * resultText length styling + isYou color tokens.
 *
 * Pure presentational component: framer-motion stubs come from the global
 * alias in vitest.config.ts. No mocks needed beyond what's already configured.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@sky-mavis/tanto-widget', () => ({
  useRnsName: vi.fn(() => ({ data: undefined, isLoading: false })),
}));

import { DuelPlayerCard } from '@/duels/ui/DuelPlayerCard';

const baseProps = {
  address: '0xplayer000000000000000000000000000000000a',
  label: 'Tú',
  isYou: true,
};

describe('DuelPlayerCard — variant branches', () => {
  it('DPC.1 — variant=winner renders "Ganador" badge + accent palette', () => {
    render(<DuelPlayerCard {...baseProps} variant="winner" resultText="CARA" />);
    expect(screen.getByLabelText('Ganador')).toBeInTheDocument();
    expect(screen.getByText('CARA')).toBeInTheDocument();
    // truncateAddress produces "0xplay...000a" pattern (first 6 + last 4)
    expect(screen.getByText(/0xplay\.\.\.000a/)).toBeInTheDocument();
  });

  it('DPC.2 — variant=loser renders "Perdedor" badge (article has opacity 0.65)', () => {
    render(<DuelPlayerCard {...baseProps} variant="loser" resultText="CRUZ" />);
    expect(screen.getByLabelText('Perdedor')).toBeInTheDocument();
    const article = screen.getByRole('article');
    // opacity is applied via inline style
    expect(article).toHaveStyle({ opacity: '0.65' });
  });

  it('DPC.3 — variant=draw renders "Tablas" badge', () => {
    render(<DuelPlayerCard {...baseProps} variant="draw" resultText="6" />);
    expect(screen.getByLabelText('Tablas')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
  });

  it('DPC.4 — variant=resolving renders "?" placeholder + "Esperando VRF…" status', () => {
    render(<DuelPlayerCard {...baseProps} variant="resolving" />);
    expect(screen.getByLabelText('Esperando resultado')).toBeInTheDocument();
    expect(screen.getByText(/Esperando VRF/i)).toBeInTheDocument();
    // No winner/loser/draw badge in resolving variant
    expect(screen.queryByLabelText('Ganador')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Perdedor')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Tablas')).not.toBeInTheDocument();
  });
});

describe('DuelPlayerCard — resultText length styling', () => {
  it('DPC.5 — resultText ≤ 3 chars uses font-mono size class', () => {
    render(<DuelPlayerCard {...baseProps} variant="winner" resultText="78" />);
    const text = screen.getByLabelText('Resultado: 78');
    expect(text.className).toMatch(/font-mono/);
    expect(text.className).toMatch(/text-\[40px\]/);
  });

  it('DPC.6 — resultText > 3 chars uses font-display smaller class', () => {
    render(
      <DuelPlayerCard {...baseProps} variant="winner" resultText="Jaque mate" />,
    );
    const text = screen.getByLabelText('Resultado: Jaque mate');
    expect(text.className).toMatch(/font-display/);
    expect(text.className).toMatch(/text-\[22px\]/);
  });
});

describe('DuelPlayerCard — isYou color tokens', () => {
  it('DPC.7 — isYou=true paints dot bg-accent + label text-accent', () => {
    const { container } = render(
      <DuelPlayerCard {...baseProps} isYou={true} variant="resolving" />,
    );
    const dot = container.querySelector('span[aria-hidden="true"].rounded-full');
    expect(dot?.className).toMatch(/bg-accent/);
    const label = screen.getByText('Tú');
    expect(label.className).toMatch(/text-accent/);
  });

  it('DPC.8 — isYou=false paints dot bg-opponent-blue + label text-opponent-blue', () => {
    const { container } = render(
      <DuelPlayerCard
        {...baseProps}
        isYou={false}
        label="Oponente"
        variant="resolving"
      />,
    );
    const dot = container.querySelector('span[aria-hidden="true"].rounded-full');
    expect(dot?.className).toMatch(/bg-opponent-blue/);
    const label = screen.getByText('Oponente');
    expect(label.className).toMatch(/text-opponent-blue/);
  });
});
