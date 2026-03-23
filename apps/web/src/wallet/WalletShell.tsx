'use client';

import type { ReactNode } from 'react';
import { MockWalletProvider, useWallet } from '@/wallet/context/MockWalletProvider';
import { ConnectWalletModal } from '@/wallet/connect/ConnectWalletModal';

function WalletModal() {
  const { isConnectModalOpen, openConnectModal: _open, closeConnectModal, connect, isConnecting } = useWallet();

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

export function WalletShell({ children }: { children: ReactNode }) {
  return (
    <MockWalletProvider>
      {children}
      <WalletModal />
    </MockWalletProvider>
  );
}
