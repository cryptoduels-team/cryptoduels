'use client';

import type { ReactNode } from 'react';
import { useWallet } from '@/wallet/context/MockWalletProvider';
import { FloatingNav } from '@/shared/ui/FloatingNav';
import { useRoutePrefetch } from '@/shared/hooks/useRoutePrefetch';

export function AppShell({ children }: { children: ReactNode }) {
  const { isConnected, address, balance, openConnectModal } = useWallet();
  useRoutePrefetch();

  return (
    <>
      <div className="pointer-events-none sticky top-0 z-40 flex justify-center px-4 pt-0">
        <FloatingNav
          variant={isConnected ? 'authenticated' : 'public'}
          balance={isConnected ? balance : undefined}
          address={isConnected ? (address ?? undefined) : undefined}
          onConnectClick={openConnectModal}
        />
      </div>

      <main data-slot="main">{children}</main>
    </>
  );
}
