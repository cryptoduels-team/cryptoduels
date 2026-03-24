'use client';

import { assertMockMode } from '@/shared/lib/env';
import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

// @security Mock wallet provider must never execute in production.
assertMockMode('MockWalletProvider');
import { MOCK_TRANSACTIONS } from '@/wallet/data/mock-transactions';
import type { Transaction } from '@/wallet/data/mock-transactions';

interface WalletContextValue {
  address: string | null;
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

const WalletContext = createContext<WalletContextValue | null>(null);

const MOCK_ADDRESS = '0x7a3Fc5D8bF91e22849FF7E8B5cDE18A31F4c8b12';
const MOCK_BALANCE = '250.00';
const MOCK_ESCROW = '0.00';

export function MockWalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);

  const connect = useCallback(async () => {
    setIsConnecting(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    setAddress(MOCK_ADDRESS);
    setIsConnected(true);
    setIsConnecting(false);
    setIsConnectModalOpen(false);
  }, []);

  const disconnect = useCallback(() => {
    setAddress(null);
    setIsConnected(false);
  }, []);

  const openConnectModal = useCallback(() => {
    setIsConnectModalOpen(true);
  }, []);

  const closeConnectModal = useCallback(() => {
    setIsConnectModalOpen(false);
  }, []);

  return (
    <WalletContext.Provider
      value={{
        address,
        isConnected,
        balance: isConnected ? MOCK_BALANCE : '0.00',
        escrowBalance: MOCK_ESCROW,
        transactions: isConnected ? MOCK_TRANSACTIONS : [],
        isConnecting,
        connect,
        disconnect,
        openConnectModal,
        closeConnectModal,
        isConnectModalOpen,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useWallet must be used inside MockWalletProvider');
  }
  return ctx;
}
