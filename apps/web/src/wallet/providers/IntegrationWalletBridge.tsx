'use client';

import { type ReactNode, useState } from 'react';
import { useAccount, useConnect, useDisconnect } from 'wagmi';
import { WalletContext } from '@/wallet/context/WalletContext';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';

/**
 * Bridge variant that does NOT consume Tanto Widget hooks. Used in integration
 * mode (chain 31337) where the Playwright test injects window.ethereum directly
 * and the connect flow goes through wagmi `injected()`.
 *
 * Must be rendered as a child of WagmiProvider so it can consume its hooks.
 * Populates WalletContext.Provider so that consumer components calling
 * useWallet() work identically in mock and real mode.
 */
export function IntegrationWalletBridge({ children }: { children: ReactNode }) {
  const { address, isConnected, isConnecting } = useAccount();
  const { disconnect } = useDisconnect();
  const { connectAsync, connectors } = useConnect();
  const { formatted: balance } = usePlayerBalance(address);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);

  async function connect() {
    setIsConnectModalOpen(true);
    const connector = connectors[0];
    if (!connector) {
      setIsConnectModalOpen(false);
      throw new Error('No injected connector available');
    }
    try {
      await connectAsync({ connector });
    } finally {
      setIsConnectModalOpen(false);
    }
  }

  /**
   * Bugfix engram #1614 — in integration mode there is NO wallet-selection
   * modal mounted (Tanto Widget bypass; ConnectWalletModal not rendered by
   * IntegrationWalletBridge). The shared `StickyFloatingNav` button calls
   * `openConnectModal`, so this MUST trigger the connect directly or the
   * click is a no-op. Fire-and-forget: errors are surfaced via console and
   * the UI stays interactive (catch keeps the click idempotent — repeated
   * clicks just retry until a connector succeeds).
   */
  function openConnectModal() {
    void connect().catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[IntegrationWalletBridge] connect failed via openConnectModal: ${message}`,
      );
    });
  }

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
        closeConnectModal: () => setIsConnectModalOpen(false),
        isConnectModalOpen,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}
