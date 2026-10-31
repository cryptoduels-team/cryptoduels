import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BalanceCard } from './BalanceCard';

/**
 * BalanceCard breakdown tiles — fund-adjacent honesty contract (JD-1).
 *
 * A zero tile next to a real total reads as misinformation: the EN JUEGO
 * (ESCROW) / EN RETIRO tiles render ONLY when the caller passes a real
 * source; DISPONIBLE mirrors the balance read.
 *
 * The tile says ESCROW, not custodia: SPEC.md §Terminología defines `Escrow`
 * as the USDC locked on-chain during an active duel, and frame 07 uses that
 * word. A second name for the same state is how a reader starts guessing.
 */
describe('BalanceCard — breakdown tiles', () => {
  it('BC.1 — renders the total and the DISPONIBLE tile', () => {
    render(<BalanceCard balance="250.00" available="250.00" />);

    expect(screen.getByText('SALDO TOTAL')).toBeInTheDocument();
    expect(screen.getByText('DISPONIBLE')).toBeInTheDocument();
    expect(screen.getAllByText('250.00').length).toBeGreaterThanOrEqual(2);
  });

  it('BC.2 — omits EN JUEGO and EN RETIRO when no source is wired', () => {
    render(<BalanceCard balance="250.00" available="250.00" />);

    expect(screen.queryByText('EN JUEGO (ESCROW)')).not.toBeInTheDocument();
    expect(screen.queryByText('EN RETIRO')).not.toBeInTheDocument();
  });

  it('BC.3 — renders the source-backed tiles when values are provided', () => {
    render(<BalanceCard balance="250.00" available="30.00" escrow="220.00" withdrawal="15.00" />);

    expect(screen.getByText('EN JUEGO (ESCROW)')).toBeInTheDocument();
    expect(screen.getByText('220.00')).toBeInTheDocument();
    expect(screen.getByText('EN RETIRO')).toBeInTheDocument();
    expect(screen.getByText('15.00')).toBeInTheDocument();
    expect(screen.getByText('30.00')).toBeInTheDocument();
  });

  it('BC.4 — marks the total as verified on-chain', () => {
    // Frame 07 puts this badge beside SALDO TOTAL. It is not decoration: the
    // number is read from the contract, so claiming it is cheap and true.
    render(<BalanceCard balance="250.00" available="250.00" />);

    expect(screen.getByText('VERIFICADO ON-CHAIN')).toBeInTheDocument();
  });
});
