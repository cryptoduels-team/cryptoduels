'use client';

import { type ReactNode, useState } from 'react';
import { assertMockMode } from '@/shared/lib/env';

// @security Mock wallet provider must never execute in production.
assertMockMode('MockWalletProvider');

import { WalletContext } from '@/wallet/context/WalletContext';
import { MOCK_TRANSACTIONS } from '@/wallet/data/mock-transactions';

// Re-export useWallet so MockWalletShellInner (which is already behind assertMockMode)
// can keep its existing import path.
export { useWallet } from '@/wallet/context/WalletContext';

const MOCK_ADDRESS: `0x${string}` = '0x7a3Fc5D8bF91e22849FF7E8B5cDE18A31F4c8b12';
const MOCK_BALANCE = '250.00';
const MOCK_ESCROW = '0.00';

export function MockWalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<`0x${string}` | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);

  async function connect() {
    setIsConnecting(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    setAddress(MOCK_ADDRESS);
    setIsConnected(true);
    setIsConnecting(false);
    setIsConnectModalOpen(false);
  }

  function disconnect() {
    setAddress(null);
    setIsConnected(false);
  }

  function openConnectModal() {
    setIsConnectModalOpen(true);
  }

  function closeConnectModal() {
    setIsConnectModalOpen(false);
  }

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
