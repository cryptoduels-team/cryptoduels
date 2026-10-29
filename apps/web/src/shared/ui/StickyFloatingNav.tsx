'use client';

import { useRoutePrefetch } from '@/shared/hooks/useRoutePrefetch';
import { FloatingNav } from '@/shared/ui/FloatingNav';
import { PlatformStats } from '@/shared/ui/PlatformStats';
import { useWalletOptional } from '@/wallet/context/WalletContext';

/**
 * Sticky nav shell — reads wallet state, delegates to FloatingNav with the
 * correct variant (public | authenticated | landing), and appends the platform
 * stats strip on product routes only.
 */
export function StickyFloatingNav({ landing }: { landing?: boolean }) {
  const wallet = useWalletOptional();
  useRoutePrefetch();

  const variant: 'authenticated' | 'public' | 'landing' = landing
    ? 'landing'
    : wallet?.isConnected
      ? 'authenticated'
      : 'public';

  return (
    /* pointer-events-none: prevents sticky band from blocking page content.
       FloatingNav restores pointer-events-auto on its <nav> element. */
    <div className="pointer-events-none sticky top-0 z-40">
      <FloatingNav
        variant={variant}
        balance={landing ? undefined : wallet?.isConnected ? wallet.balance : undefined}
        address={
          landing ? undefined : wallet?.isConnected ? (wallet.address ?? undefined) : undefined
        }
        onConnectClick={landing ? undefined : wallet?.openConnectModal}
        onDisconnectClick={
          landing ? undefined : wallet?.isConnected ? wallet.disconnect : undefined
        }
      />
      {/* Platform stats strip — below nav on product routes only */}
      {!landing && <PlatformStats />}
    </div>
  );
}
