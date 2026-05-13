'use client';

import { useTantoModal } from '@sky-mavis/tanto-widget';
import { type ReactNode, useEffect } from 'react';
import { useAccount, useConnect, useDisconnect } from 'wagmi';
import { WalletContext } from '@/wallet/context/WalletContext';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';

/**
 * Production bridge — uses Tanto Widget modal for wallet selection (Ronin
 * Wallet, Waypoint, WalletConnect) and falls back to wagmi's first connector
 * if the Tanto modal is unavailable. Surfaces an explicit error when neither
 * the modal nor any connector is available, so consumers can render UX
 * feedback instead of treating it as a silent no-op.
 *
 * Must be rendered inside WagmiProvider + TantoProvider so it can consume
 * their hooks. Populates WalletContext.Provider so useWallet() consumers
 * work identically in mock and real mode.
 */
export function Web3WalletBridge({ children }: { children: ReactNode }) {
  const { address, isConnected, isConnecting } = useAccount();
  const { disconnect } = useDisconnect();
  const { connectAsync, connectors } = useConnect();
  const { open: isConnectModalOpen, show, hide } = useTantoModal();
  const { formatted: balance, error: balanceError } = usePlayerBalance(address);

  // Structured diagnostic when wallet is connected but vault balance read
  // fails — fund-adjacent signal (user might be about to deposit/withdraw
  // against a stale view). Shape is prepared for Sentry.captureException once
  // the SDK is wired (tech-debt: shared/observability/sentry-setup). Until
  // then this surfaces in browser devtools + Vercel function logs only.
  useEffect(() => {
    if (isConnected && balanceError) {
      console.error('[Web3WalletBridge] balance-read-failed', {
        component: 'Web3WalletBridge',
        address: address ?? null,
        isConnected,
        message: balanceError.message,
      });
    }
  }, [address, balanceError, isConnected]);

  async function connect() {
    // Prefer opening the Tanto modal which handles all wallet types.
    if (show) {
      show();
      return;
    }
    // Fallback: programmatic connect with first available connector.
    const connector = connectors[0];
    if (!connector) {
      // Loud, symmetric with IntegrationWalletBridge — error boundaries / UX
      // can surface this instead of treating a missing wallet stack as
      // "click did nothing".
      throw new Error('No wallet connector available');
    }
    await connectAsync({ connector });
  }

  // Safe defaults for the modal API — `useTantoModal` may return undefined
  // `show`/`hide` if the TantoProvider hasn't initialized yet. The
  // WalletContextValue contract declares both as non-nullable callables, so
  // we wrap with no-ops + a diagnostic to avoid TypeError at call sites.
  const openConnectModal = show ?? (() => {
    console.error('[Web3WalletBridge] openConnectModal called before TantoProvider ready');
  });
  const closeConnectModal = hide ?? (() => {
    console.error('[Web3WalletBridge] closeConnectModal called before TantoProvider ready');
  });

  return (
    <WalletContext.Provider
      value={{
        address: address ?? null,
        isConnected,
        isConnecting,
        balance: balance ?? '0',
        // @security Escrow balance is not yet implemented on-chain (MVP scope).
        // Hardcoded '0.00' is safe: no escrow funds exist in the current contract.
        escrowBalance: '0.00',
        // @security Transaction history will come from on-chain events / subgraph post-MVP.
        transactions: [],
        connect,
        disconnect,
        openConnectModal,
        closeConnectModal,
        isConnectModalOpen,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}
