import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@sky-mavis/tanto-widget', () => ({
  useRnsAddress: vi.fn(() => ({ data: undefined, isLoading: false })),
}));

import { useRnsAddress } from '@sky-mavis/tanto-widget';
import { RnsAddressInput } from './RnsAddressInput';

describe('RnsAddressInput', () => {
  it('renders input with placeholder', () => {
    render(<RnsAddressInput onResolve={vi.fn()} />);
    expect(screen.getByPlaceholderText('player.ron o 0x...')).toBeInTheDocument();
  });

  it('calls onResolve with hex address on Enter', async () => {
    const onResolve = vi.fn();
    render(<RnsAddressInput onResolve={onResolve} />);
    const input = screen.getByPlaceholderText('player.ron o 0x...');
    const user = userEvent.setup();
    await user.type(input, '0x1234567890abcdef1234567890abcdef12345678{enter}');
    expect(onResolve).toHaveBeenCalledWith('0x1234567890abcdef1234567890abcdef12345678');
  });

  it('shows error for invalid input', async () => {
    render(<RnsAddressInput onResolve={vi.fn()} />);
    const input = screen.getByPlaceholderText('player.ron o 0x...');
    const user = userEvent.setup();
    await user.type(input, 'not-valid{enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Formato no válido');
  });

  it('shows resolving status for .ron names', async () => {
    vi.mocked(useRnsAddress).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as ReturnType<typeof useRnsAddress>);
    render(<RnsAddressInput onResolve={vi.fn()} />);
    const input = screen.getByPlaceholderText('player.ron o 0x...');
    const user = userEvent.setup();
    await user.type(input, 'vitalik.ron{enter}');
    expect(screen.getByText('Resolviendo nombre RNS...')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    render(<RnsAddressInput onResolve={vi.fn()} disabled />);
    expect(screen.getByPlaceholderText('player.ron o 0x...')).toBeDisabled();
  });
});
