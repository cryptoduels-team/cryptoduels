import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PrizeDisplay } from './PrizeDisplay';

describe('PrizeDisplay', () => {
  it('renders "Ganaste X USDC" with the prize amount formatted from BigInt (6 decimals)', () => {
    render(<PrizeDisplay prize={1_940_000n} />);
    expect(screen.getByText(/1\.94/)).toBeInTheDocument();
    expect(screen.getByText(/USDC/)).toBeInTheDocument();
  });

  it('applies tabular-nums class for numeric alignment', () => {
    render(<PrizeDisplay prize={1_940_000n} />);
    expect(screen.getByText(/1\.94/)).toHaveClass('tabular-nums');
  });

  it('handles zero prize correctly', () => {
    render(<PrizeDisplay prize={0n} />);
    expect(screen.getByText(/0/)).toBeInTheDocument();
  });
});
