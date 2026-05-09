'use client';

import { createContext, useContext } from 'react';

/**
 * Unified wallet context — shared between mock and real providers.
 *
 * Both MockWalletProvider and Web3Provider populate this context.
 * Consumer components import `useWallet` from here (never from the
 * provider files directly) so they work in both modes without
 * triggering assertMockMode guards.
 */
export interface WalletContextValue {
  address: `0x${string}` | null;
  isConnected: boolean;
  balance: string;
  escrowBalance: string;
  transactions: unknown[];
  isConnecting: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  openConnectModal: () => void;
  closeConnectModal: () => void;
  isConnectModalOpen: boolean;
}

export const WalletContext = createContext<WalletContextValue | null>(null);

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error(
      'useWallet must be used inside WalletShell (MockWalletProvider or Web3Provider)',
    );
  }
  return ctx;
}
