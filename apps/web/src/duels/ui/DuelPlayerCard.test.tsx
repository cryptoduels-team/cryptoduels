/**
 * DuelPlayerCard — variant-driven rendering: resolving/winner/loser +
 * resultText length styling + isYou color tokens.
 *
 * Pure presentational component: framer-motion stubs come from the global
 * alias in vitest.config.ts. No mocks needed beyond what's already configured.
 *
 * Draw variant test removed: per-product-rule draws are impossible.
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

  it('DPC.3 — variant=resolving renders "?" placeholder + "Esperando VRF…" status', () => {
    render(<DuelPlayerCard {...baseProps} variant="resolving" />);
    expect(screen.getByLabelText('Esperando resultado')).toBeInTheDocument();
    expect(screen.getByText(/Esperando VRF/i)).toBeInTheDocument();
    // No winner/loser badge in resolving variant
    expect(screen.queryByLabelText('Ganador')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Perdedor')).not.toBeInTheDocument();
  });
});

describe('DuelPlayerCard — resultText length styling', () => {
  it('DPC.4 — resultText ≤ 3 chars uses font-mono size class', () => {
    render(<DuelPlayerCard {...baseProps} variant="winner" resultText="78" />);
    const text = screen.getByLabelText('Resultado: 78');
    expect(text.className).toMatch(/font-mono/);
    expect(text.className).toMatch(/text-\[40px\]/);
  });

  it('DPC.5 — resultText > 3 chars uses font-display smaller class', () => {
    render(<DuelPlayerCard {...baseProps} variant="winner" resultText="Jaque mate" />);
    const text = screen.getByLabelText('Resultado: Jaque mate');
    expect(text.className).toMatch(/font-display/);
    expect(text.className).toMatch(/text-\[22px\]/);
  });
});

describe('DuelPlayerCard — isYou color tokens', () => {
  it('DPC.6 — isYou=true paints dot bg-accent + label text-accent', () => {
    const { container } = render(
      <DuelPlayerCard {...baseProps} isYou={true} variant="resolving" />,
    );
    const dot = container.querySelector('span[aria-hidden="true"].rounded-full');
    expect(dot?.className).toMatch(/bg-accent/);
    const label = screen.getByText('Tú');
    expect(label.className).toMatch(/text-accent/);
  });

  it('DPC.7 — isYou=false paints dot bg-opponent-blue + label text-opponent-blue', () => {
    const { container } = render(
      <DuelPlayerCard {...baseProps} isYou={false} label="Oponente" variant="resolving" />,
    );
    const dot = container.querySelector('span[aria-hidden="true"].rounded-full');
    expect(dot?.className).toMatch(/bg-opponent-blue/);
    const label = screen.getByText('Oponente');
    expect(label.className).toMatch(/text-opponent-blue/);
  });
});

describe('DuelPlayerCard — result labels', () => {
  it('DPC.8 — variant=winner shows "tu tirada" for the player', () => {
    render(<DuelPlayerCard {...baseProps} variant="winner" resultText="CARA" />);
    expect(screen.getByText('tu tirada')).toBeInTheDocument();
  });

  it('DPC.9 — variant=loser shows "su tirada" for the opponent', () => {
    render(
      <DuelPlayerCard
        {...baseProps}
        isYou={false}
        label="Oponente"
        variant="winner"
        resultText="CRUZ"
      />,
    );
    expect(screen.getByText('su tirada')).toBeInTheDocument();
  });

  it('DPC.10 — hiding the label in resolving/verifying states', () => {
    render(<DuelPlayerCard {...baseProps} variant="resolving" />);
    expect(screen.queryByText('tu tirada')).toBeNull();
    expect(screen.queryByText('su tirada')).toBeNull();
  });
});
