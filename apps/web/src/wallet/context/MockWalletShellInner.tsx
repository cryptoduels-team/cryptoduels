'use client';

import { mock } from '@wagmi/connectors';
import type { ReactNode } from 'react';
import { createConfig, http, WagmiProvider } from 'wagmi';
import { hardhat } from 'wagmi/chains';
import { assertMockMode } from '@/shared/lib/env';
import { ConnectWalletModal } from '@/wallet/connect/ConnectWalletModal';
import { MOCK_ADDRESS, MockWalletProvider, useWallet } from '@/wallet/context/MockWalletProvider';

// @security Mock wallet shell must never execute in production.
assertMockMode('MockWalletShellInner');

// Mock mode swaps the wallet for a fake context, but pages still call wagmi hooks
// (useAccount, and everything usePlayerBalance and useDepositFlow build on). Without
// a wagmi provider those throw WagmiProviderNotFoundError, the error boundary
// catches it, and the page renders "Algo salió mal" while the server logs nothing.
// A local-only config keeps those hooks resolvable and calls no real chain.
//
// The `mock` connector is what lets the fake handshake actually connect wagmi, so
// `useAccount()` reports the same address the nav shows instead of staying
// disconnected. A provider with no connector would resolve the hooks and still
// leave every wallet-gated control disabled.
const mockWagmiConfig = createConfig({
  chains: [hardhat],
  transports: { [hardhat.id]: http() },
  ssr: true,
  connectors: [mock({ accounts: [MOCK_ADDRESS] })],
});

function WalletModal() {
  const { isConnectModalOpen, closeConnectModal, connect, isConnecting } = useWallet();

  return (
    <ConnectWalletModal
      open={isConnectModalOpen}
      onOpenChange={(open: boolean) => {
        if (!open) closeConnectModal();
      }}
      onConnect={connect}
      isConnecting={isConnecting}
    />
  );
}

export function MockWalletShellInner({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={mockWagmiConfig}>
      <MockWalletProvider>
        {children}
        <WalletModal />
      </MockWalletProvider>
    </WagmiProvider>
  );
}
