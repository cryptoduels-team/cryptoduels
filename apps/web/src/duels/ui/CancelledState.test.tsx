import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CancelledState } from './CancelledState';

describe('CancelledState (rds-01 — tabular-nums)', () => {
  it('renders entry amount with tabular-nums for numeric alignment', () => {
    render(
      <CancelledState
        reason="timeout"
        entryAmount="5.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );

    const amountText = screen.getByText(/5\.00 USDC/);
    expect(amountText).toBeInTheDocument();
    expect(amountText.className).toContain('tabular-nums');
  });

  it('renders different amounts with tabular-nums', () => {
    render(
      <CancelledState
        reason="emergency"
        entryAmount="25.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );

    const amountText = screen.getByText(/25\.00 USDC/);
    expect(amountText.className).toContain('tabular-nums');
  });
});
