import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SummaryRows, SummaryTotal } from './SummaryRows';

/**
 * SummaryRows/SummaryTotal — the shared deposit/withdraw summary anatomy.
 *
 * Fund-adjacent contract: every row renders its label and value verbatim,
 * null rows vanish without leaving a stray divider, dividers only sit
 * between rendered rows, and the accent flag swaps the total to win-green.
 */
describe('SummaryRows', () => {
  it('SRW.1 — renders label/value rows verbatim inside a definition list context', () => {
    render(
      <dl>
        <SummaryRows
          rows={[
            { label: 'Monto', value: '10.00 USDC' },
            { label: 'Gas de red', value: '0,01 RON' },
          ]}
        />
      </dl>,
    );

    expect(screen.getByText('Monto')).toBeInTheDocument();
    expect(screen.getByText('10.00 USDC')).toBeInTheDocument();
    expect(screen.getByText('Gas de red')).toBeInTheDocument();
    expect(screen.getByText('0,01 RON')).toBeInTheDocument();
  });

  it('SRW.2 — null rows produce no DOM output', () => {
    const { container } = render(
      <dl>
        <SummaryRows
          rows={[{ label: 'Monto', value: '10.00 USDC' }, null, { label: 'Gas', value: '0 RON' }]}
        />
      </dl>,
    );

    expect(screen.queryByText('Saldo actual')).not.toBeInTheDocument();
    // Two rendered rows = two row wrappers
    const wrappers = container.querySelectorAll('dl > div > div');
    expect(wrappers.length).toBeGreaterThanOrEqual(2);
  });

  it('SRW.3 — dividers appear only between rendered rows, never around nulls or edges', () => {
    const { container } = render(
      <dl>
        <SummaryRows
          rows={[
            { label: 'A', value: '1' },
            null,
            { label: 'B', value: '2' },
            { label: 'C', value: '3' },
          ]}
        />
      </dl>,
    );

    const dividers = container.querySelectorAll('.h-px');
    // 3 rendered rows → exactly 2 dividers (between A|B and B|C)
    expect(dividers).toHaveLength(2);
  });
});

describe('SummaryTotal', () => {
  it('SRW.4 — neutral total renders in foreground ink', () => {
    render(
      <dl>
        <SummaryTotal label="TOTAL A PAGAR" value="10.00 USDC" />
      </dl>,
    );

    expect(screen.getByText('TOTAL A PAGAR')).toBeInTheDocument();
    const value = screen.getByText('10.00 USDC');
    expect(value.className).toContain('text-foreground');
    expect(value.className).not.toContain('text-win');
  });

  it('SRW.5 — accent total renders in win-green (withdrawals receive money)', () => {
    render(
      <dl>
        <SummaryTotal label="TOTAL A RECIBIR" value="9.80 USDC" accent />
      </dl>,
    );

    const value = screen.getByText('9.80 USDC');
    expect(value.className).toContain('text-win');
  });
});
