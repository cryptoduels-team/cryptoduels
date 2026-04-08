/**
 * Tests for WalletContext — createContext + useWallet guard.
 */

import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { WalletContext, useWallet, type WalletContextValue } from './WalletContext';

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
    }).toThrow('useWallet must be used inside WalletShell');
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
