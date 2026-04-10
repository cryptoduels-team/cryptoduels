'use client';

import { useRoutePrefetch } from '@/shared/hooks/useRoutePrefetch';
import { FloatingNav } from '@/shared/ui/FloatingNav';
import { useWallet } from '@/wallet/context/WalletContext';

export function StickyFloatingNav() {
  const { isConnected, address, balance, openConnectModal, disconnect } = useWallet();
  useRoutePrefetch();

  return (
    /* pointer-events-none: prevents sticky band from blocking page content.
       FloatingNav restores pointer-events-auto on its <nav> element. */
    <div className="pointer-events-none sticky top-0 z-40 flex justify-center px-4 pt-0">
      <FloatingNav
        variant={isConnected ? 'authenticated' : 'public'}
        balance={isConnected ? balance : undefined}
        address={isConnected ? (address ?? undefined) : undefined}
        onConnectClick={openConnectModal}
        onDisconnectClick={isConnected ? disconnect : undefined}
      />
    </div>
  );
}
