'use client';

import { useWallet } from '@/wallet/context/MockWalletProvider';
import { FloatingNav } from '@/shared/ui/FloatingNav';
import { useRoutePrefetch } from '@/shared/hooks/useRoutePrefetch';

export function LandingNav() {
  const { isConnected, address, balance, openConnectModal } = useWallet();
  useRoutePrefetch();

  return (
    <>
      {/* pointer-events-none: prevents sticky band from blocking page content scroll/clicks.
          FloatingNav restores pointer-events-auto on its <nav> element. */}
      <div className="pointer-events-none sticky top-0 z-40 flex justify-center px-4 pt-0">
        <FloatingNav
          variant={isConnected ? 'authenticated' : 'public'}
          balance={isConnected ? balance : undefined}
          address={isConnected ? (address ?? undefined) : undefined}
          onConnectClick={openConnectModal}
        />
      </div>
    </>
  );
}
