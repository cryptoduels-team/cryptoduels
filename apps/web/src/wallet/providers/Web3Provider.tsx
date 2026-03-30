'use client';

import { useEffect, type ReactNode } from 'react';
import { WagmiProvider, useAccount, useDisconnect, useConnect } from 'wagmi';
import { TantoProvider, darkTheme, useTantoModal } from '@sky-mavis/tanto-widget';
import { getWagmiConfig } from '@/lib/wagmi';
import { CHAIN_ID } from '@/contracts/addresses';
import { WalletContext } from '@/wallet/context/WalletContext';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';

/**
 * Dark theme matching CryptoDuels shadcn/ui design tokens.
 * Customizes Tanto Widget modal to blend with the app's visual language.
 */
// Tanto Widget darkTheme() requires raw CSS color values — CSS variables
// are not supported in this JS config API. This oklch value matches --accent.
const tantoTheme = darkTheme({
  buttonPrimaryBackground: 'oklch(0.71 0.097 111.7)', // --accent equivalent
  modalBorderRadius: '0.75rem',
});

const waypointClientId = process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ?? '';

interface Web3ProviderProps {
  children: ReactNode;
}

/**
 * Bridge between Wagmi/Tanto hooks and the unified WalletContext.
 *
 * Must be rendered as a child of WagmiProvider + TantoProvider so it can
 * consume their hooks. Populates WalletContext.Provider so that consumer
 * components calling useWallet() work identically in mock and real mode.
 */
function Web3WalletBridge({ children }: { children: ReactNode }) {
  const { address, isConnected, isConnecting } = useAccount();
  const { disconnect } = useDisconnect();
  const { connectAsync, connectors } = useConnect();
  const { open: isConnectModalOpen, show, hide } = useTantoModal();
  const { formatted: balance, error: balanceError } = usePlayerBalance(address);

  // Log diagnostics when wallet is connected but balance read fails
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally log only on error change
  useEffect(() => {
    if (isConnected && balanceError) {
      console.error(
        '[Web3WalletBridge] Wallet connected but vault balance read failed:',
        balanceError.message,
      );
    }
  }, [balanceError, isConnected]);

  async function connect() {
    // Prefer opening the Tanto modal which handles all wallet types.
    // Fallback: programmatic connect with first available connector.
    if (show) {
      show();
      return;
    }
    const connector = connectors[0];
    if (connector) {
      await connectAsync({ connector });
    }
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
        openConnectModal: show,
        closeConnectModal: hide,
        isConnectModalOpen,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

/**
 * Web3Provider — wraps WagmiProvider + TantoProvider + WalletContext bridge.
 *
 * QueryClientProvider is provided by QueryProvider in layout.tsx, which wraps
 * WalletShell (and thus this component). Wagmi v2 reuses the existing TanStack
 * Query client from the nearest ancestor QueryClientProvider.
 *
 * This component is loaded via dynamic import with { ssr: false } from
 * WalletShell.tsx, ensuring tanto-widget and wagmi never execute on the server.
 */
export function Web3Provider({ children }: Web3ProviderProps) {
  const config = getWagmiConfig();

  return (
    <WagmiProvider config={config}>
      <TantoProvider
        theme={tantoTheme}
        config={{
          clientId: waypointClientId,
          initialChainId: CHAIN_ID,
        }}
      >
        <Web3WalletBridge>{children}</Web3WalletBridge>
      </TantoProvider>
    </WagmiProvider>
  );
}
