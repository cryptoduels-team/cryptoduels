'use client';

import { type ReactNode, useState } from 'react';
import { useConnect, useDisconnect } from 'wagmi';
import { assertMockMode } from '@/shared/lib/env';

// @security Mock wallet provider must never execute in production.
assertMockMode('MockWalletProvider');

import { WalletContext } from '@/wallet/context/WalletContext';
import { MOCK_TRANSACTIONS } from '@/wallet/data/mock-transactions';

// Re-export useWallet so MockWalletShellInner (which is already behind assertMockMode)
// can keep its existing import path.
export { useWallet } from '@/wallet/context/WalletContext';

export const MOCK_ADDRESS: `0x${string}` = '0x7a3Fc5D8bF91e22849FF7E8B5cDE18A31F4c8b12';
const MOCK_BALANCE = '250.00';
const MOCK_ESCROW = '250.00';

export function MockWalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<`0x${string}` | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);

  // The nav reads this context, but the deposit and withdraw pages read wagmi
  // (`useAccount` directly, and through `useDepositFlow`/`usePlayerBalance`). With
  // only the fake context connected the nav said "Billetera conectada" while those
  // pages still rendered their disconnected variants — the CTA stuck on "Conectar
  // billetera primero" and the balance as "--". Driving the wagmi connector in the
  // same handshake collapses the two states into one.
  const { connectors, connectAsync } = useConnect();
  const { disconnect: disconnectWagmi } = useDisconnect();
  const connector = connectors[0];

  async function connect() {
    setIsConnecting(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    if (connector) {
      try {
        await connectAsync({ connector });
      } catch {
        // Already connected, or the connector refused. The fake state below is what
        // the nav renders, so a failure here must not break the handshake.
      }
    }
    setAddress(MOCK_ADDRESS);
    setIsConnected(true);
    setIsConnecting(false);
    setIsConnectModalOpen(false);
  }

  function disconnect() {
    disconnectWagmi();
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
