'use client';

import { useRoutePrefetch } from '@/shared/hooks/useRoutePrefetch';
import { FloatingNav } from '@/shared/ui/FloatingNav';
import { useWalletOptional } from '@/wallet/context/WalletContext';

export function StickyFloatingNav() {
  // Provider-optional by design: inside the (app) route group WalletShell
  // supplies real wallet state; on the landing (no web3 providers, SEO) the
  // nav degrades to a navigation-only CTA instead of a dead connect button.
  const wallet = useWalletOptional();
  const isConnected = wallet?.isConnected ?? false;
  const address = wallet?.address ?? null;
  const balance = wallet?.balance ?? '0.00';
  const openConnectModal = wallet?.openConnectModal;
  const disconnect = wallet?.disconnect;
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
