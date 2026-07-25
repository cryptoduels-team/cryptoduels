'use client';

import type { ReactNode } from 'react';
import { assertMockMode } from '@/shared/lib/env';
import { ConnectWalletModal } from '@/wallet/connect/ConnectWalletModal';
import { MockWalletProvider, useWallet } from '@/wallet/context/MockWalletProvider';

// @security Mock wallet shell must never execute in production.
assertMockMode('MockWalletShellInner');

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
    <MockWalletProvider>
      {children}
      <WalletModal />
    </MockWalletProvider>
  );
}
