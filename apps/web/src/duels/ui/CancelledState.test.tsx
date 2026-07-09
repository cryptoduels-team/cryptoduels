import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CancelledState } from './CancelledState';

describe('CancelledState', () => {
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

  it('renders and fires Jugar de nuevo button', async () => {
    const onPlayAgain = vi.fn();
    render(
      <CancelledState
        reason="timeout"
        entryAmount="5.00"
        onPlayAgain={onPlayAgain}
        onBackToLobby={() => {}}
      />,
    );

    const button = screen.getByRole('button', { name: /jugar de nuevo/i });
    expect(button).toBeInTheDocument();
    await userEvent.click(button);
    expect(onPlayAgain).toHaveBeenCalledOnce();
  });

  it('renders and fires Volver al lobby button', async () => {
    const onBackToLobby = vi.fn();
    render(
      <CancelledState
        reason="emergency"
        entryAmount="25.00"
        onPlayAgain={() => {}}
        onBackToLobby={onBackToLobby}
      />,
    );

    const button = screen.getByRole('button', { name: /volver al lobby/i });
    expect(button).toBeInTheDocument();
    await userEvent.click(button);
    expect(onBackToLobby).toHaveBeenCalledOnce();
  });
});
