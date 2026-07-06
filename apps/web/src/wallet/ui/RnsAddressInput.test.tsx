import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@sky-mavis/tanto-widget', () => ({
  useRnsAddress: vi.fn(() => ({ data: undefined, isLoading: false })),
}));

import { RnsAddressInput } from './RnsAddressInput';
import { useRnsAddress } from '@sky-mavis/tanto-widget';

describe('RnsAddressInput', () => {
  it('renders input with placeholder', () => {
    render(<RnsAddressInput onResolve={vi.fn()} />);
    expect(screen.getByPlaceholderText('player.ron o 0x...')).toBeInTheDocument();
  });

  it('calls onResolve with hex address on Enter', () => {
    const onResolve = vi.fn();
    render(<RnsAddressInput onResolve={onResolve} />);
    const input = screen.getByPlaceholderText('player.ron o 0x...');
    fireEvent.change(input, { target: { value: '0x1234567890abcdef1234567890abcdef12345678' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onResolve).toHaveBeenCalledWith('0x1234567890abcdef1234567890abcdef12345678');
  });

  it('shows error for invalid input', () => {
    render(<RnsAddressInput onResolve={vi.fn()} />);
    const input = screen.getByPlaceholderText('player.ron o 0x...');
    fireEvent.change(input, { target: { value: 'not-valid' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('Formato no válido');
  });

  it('shows resolving status for .ron names', () => {
    vi.mocked(useRnsAddress).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<RnsAddressInput onResolve={vi.fn()} />);
    const input = screen.getByPlaceholderText('player.ron o 0x...');
    fireEvent.change(input, { target: { value: 'vitalik.ron' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByText('Resolviendo nombre RNS...')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    render(<RnsAddressInput onResolve={vi.fn()} disabled />);
    expect(screen.getByPlaceholderText('player.ron o 0x...')).toBeDisabled();
  });
});
