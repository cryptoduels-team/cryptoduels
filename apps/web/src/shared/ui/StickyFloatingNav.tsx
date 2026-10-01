'use client';

import { useRoutePrefetch } from '@/shared/hooks/useRoutePrefetch';
import { FloatingNav } from '@/shared/ui/FloatingNav';
import { useWalletOptional } from '@/wallet/context/WalletContext';

export function StickyFloatingNav() {
  // Provider-optional by design: inside the (app) route group WalletShell
  // supplies real wallet state; on the landing (no web3 providers, SEO) the
  // nav degrades to a navigation-only CTA instead of a dead connect button.
  //
  // No fabricated fallbacks: balance/address are only consumed when
  // isConnected is true, so their absence while disconnected is never masked
  // with placeholder values (R3-balance-default).
  const wallet = useWalletOptional();
  useRoutePrefetch();

  return (
    /* pointer-events-none: prevents sticky band from blocking page content.
       FloatingNav restores pointer-events-auto on its <nav> element. */
    <div className="pointer-events-none sticky top-0 z-40 flex justify-center px-4 pt-0">
      <FloatingNav
        variant={wallet?.isConnected ? 'authenticated' : 'public'}
        balance={wallet?.isConnected ? wallet.balance : undefined}
        address={wallet?.isConnected ? (wallet.address ?? undefined) : undefined}
        onConnectClick={wallet?.openConnectModal}
        onDisconnectClick={wallet?.isConnected ? wallet.disconnect : undefined}
      />
    </div>
  );
}
