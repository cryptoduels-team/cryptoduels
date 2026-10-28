/**
 * LiveDuelPanel — live duel rows with static security note.
 *
 * Spec: S4 (Body → Main Row → Live Panel).
 * No invented data: rows absent when there's no live data.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LiveDuelPanel } from '@/lobby/ui/LiveDuelPanel';

const MOCK_DUELS = [
  {
    player1: 'kaito.ron',
    player2: '0xdef45678901234567890123456789012345678901',
    gameName: 'Cara o cruz',
    amount: '10.00',
  },
  {
    player1: 'player1.ron',
    player2: '0xabc789...',
    gameName: 'Dados',
    amount: '25.00',
  },
];

describe('LiveDuelPanel — always renders', () => {
  it('LDP.1 — renders head "En vivo ahora" and EN JUEGO chip', () => {
    render(<LiveDuelPanel />);
    expect(screen.getByRole('heading', { level: 2, name: 'En vivo ahora' })).toBeInTheDocument();
    expect(screen.getByText('EN JUEGO')).toBeInTheDocument();
  });

  it('LDP.2 — static security note always renders', () => {
    render(<LiveDuelPanel />);
    expect(
      screen.getByText(
        'Cada bote está bloqueado en el contrato antes de empezar. El backend nunca custodia tu dinero.',
      ),
    ).toBeInTheDocument();
  });
});

describe('LiveDuelPanel — with data', () => {
  it('LDP.3 — renders duels when provided as array', () => {
    render(<LiveDuelPanel duels={MOCK_DUELS} />);
    // Name and opponent share one line in the design, so they are matched by
    // content rather than as isolated text nodes.
    expect(screen.getByText(/kaito\.ron/)).toBeInTheDocument();
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
    expect(screen.getByText('10.00 USDC')).toBeInTheDocument();
    expect(screen.getByText(/player1\.ron/)).toBeInTheDocument();
    expect(screen.getByText('Dados')).toBeInTheDocument();
    expect(screen.getByText('25.00 USDC')).toBeInTheDocument();
  });

  it('LDP.4 — truncates long addresses', () => {
    render(<LiveDuelPanel duels={MOCK_DUELS} />);
    expect(screen.getByText(/0xdef4…8901/)).toBeInTheDocument();
  });

  it('LDP.5 — each duel row is a listitem with top border', () => {
    render(<LiveDuelPanel duels={MOCK_DUELS} />);
    // The rows are real <li> elements now, so the implicit role is asserted
    // instead of the attribute the old markup used.
    expect(screen.getByRole('list', { name: 'Duelos en vivo' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('LiveDuelPanel — no data', () => {
  it('LDP.6 — null duels: no rows rendered, only head and security note', () => {
    render(<LiveDuelPanel duels={null} />);
    expect(screen.getByRole('heading', { level: 2, name: 'En vivo ahora' })).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('LDP.7 — undefined duels: no rows rendered', () => {
    render(<LiveDuelPanel />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('LDP.8 — empty array: no rows rendered', () => {
    render(<LiveDuelPanel duels={[]} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
