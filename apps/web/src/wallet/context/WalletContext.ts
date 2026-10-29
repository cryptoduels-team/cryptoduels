'use client';

import { createContext, useContext } from 'react';
import type { Transaction } from '@/wallet/data/transaction-types';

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
  transactions: Transaction[];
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
      'useWallet debe usarse dentro de WalletShell (MockWalletProvider o Web3Provider)',
    );
  }
  return ctx;
}

/**
 * Provider-optional wallet reader.
 *
 * Returns the context value when a WalletShell provider is present, or `null`
 * when the component renders outside one (e.g. the landing page, which is
 * deliberately mounted without wallet providers for SEO — see the route-group
 * layout split). Callers must degrade: no no-op connect buttons, no throws.
 *
 * Prefer the strict `useWallet()` for components that legitimately require the
 * provider (duels, lobby, withdraw) — it keeps the loud programming-error guard.
 */
export function useWalletOptional(): WalletContextValue | null {
  // useContext — the canonical hook for unconditional context reads
  // (react.dev/reference/react/useContext). use(context) is reserved for
  // conditional reads; this hook always reads.
  return useContext(WalletContext);
}
