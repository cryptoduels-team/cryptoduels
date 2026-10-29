/**
 * Tests for WalletContext — createContext + useWallet guard.
 */

import { renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  useWallet,
  useWalletOptional,
  WalletContext,
  type WalletContextValue,
} from './WalletContext';

const mockContextValue: WalletContextValue = {
  address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  isConnected: true,
  balance: '100.00',
  escrowBalance: '0.00',
  transactions: [],
  isConnecting: false,
  connect: vi.fn().mockResolvedValue(undefined),
  disconnect: vi.fn(),
  openConnectModal: () => {},
  closeConnectModal: () => {},
  isConnectModalOpen: false,
};

describe('useWallet', () => {
  it('throws when used outside WalletShell', () => {
    expect(() => {
      renderHook(() => useWallet());
    }).toThrow('useWallet debe usarse dentro de WalletShell');
  });

  it('returns context value when wrapped in provider', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      createElement(WalletContext.Provider, { value: mockContextValue }, children);

    const { result } = renderHook(() => useWallet(), { wrapper });

    expect(result.current.address).toBe('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(result.current.isConnected).toBe(true);
    expect(result.current.balance).toBe('100.00');
    expect(result.current.disconnect).toBe(mockContextValue.disconnect);
  });
});

describe('useWalletOptional', () => {
  it('returns null when used outside a provider (landing, no WalletShell)', () => {
    const { result } = renderHook(() => useWalletOptional());
    expect(result.current).toBeNull();
  });

  it('returns the context value when wrapped in a provider', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      createElement(WalletContext.Provider, { value: mockContextValue }, children);

    const { result } = renderHook(() => useWalletOptional(), { wrapper });

    expect(result.current).not.toBeNull();
    expect(result.current?.isConnected).toBe(true);
    expect(result.current?.disconnect).toBe(mockContextValue.disconnect);
  });
});
