'use client';

import { assertMockMode } from '@/shared/lib/env';
import type { ReactNode } from 'react';
import { MockWalletProvider, useWallet } from '@/wallet/context/MockWalletProvider';
import { ConnectWalletModal } from '@/wallet/connect/ConnectWalletModal';

// @security Mock wallet shell must never execute in production.
assertMockMode('MockWalletShellInner');

function WalletModal() {
  const { isConnectModalOpen, closeConnectModal, connect, isConnecting } = useWallet();

  return (
    <ConnectWalletModal
      open={isConnectModalOpen}
      onOpenChange={(open) => {
        if (!open) closeConnectModal();
      }}
      onConnect={connect}
      isConnecting={isConnecting}
    />
  );
}

export function MockWalletShellInner({ children }: { children: ReactNode }) {
  return (
    <MockWalletProvider>
      {children}
      <WalletModal />
    </MockWalletProvider>
  );
}
