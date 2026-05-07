'use client';

import { darkTheme, TantoProvider, useTantoModal } from '@sky-mavis/tanto-widget';
import { type ReactNode, useEffect, useState } from 'react';
import { useAccount, useConnect, useDisconnect, WagmiProvider } from 'wagmi';
import { CHAIN_ID } from '@/contracts/addresses';
import { getWagmiConfig, IS_INTEGRATION } from '@/lib/wagmi';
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
/**
 * Bridge variant that does NOT consume Tanto Widget hooks. Used in
 * integration mode (chain 31337) where the test injects window.ethereum
 * directly and the connect flow goes through wagmi `injected()`.
 */
function IntegrationWalletBridge({ children }: { children: ReactNode }) {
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

  return (
    <WalletContext.Provider
      value={{
        address: address ?? null,
        isConnected,
        isConnecting,
        balance: balance ?? '0',
        escrowBalance: '0.00',
        transactions: [],
        connect,
        disconnect,
        openConnectModal: () => setIsConnectModalOpen(true),
        closeConnectModal: () => setIsConnectModalOpen(false),
        isConnectModalOpen,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

function Web3WalletBridge({ children }: { children: ReactNode }) {
  const { address, isConnected, isConnecting } = useAccount();
  const { disconnect } = useDisconnect();
  const { connectAsync, connectors } = useConnect();
  const { open: isConnectModalOpen, show, hide } = useTantoModal();
  const { formatted: balance, error: balanceError } = usePlayerBalance(address);

  // Log diagnostics when wallet is connected but balance read fails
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

  // Integration mode: skip Tanto Widget. The test injects window.ethereum
  // and wagmi's injected() connector handles the connect flow directly.
  if (IS_INTEGRATION) {
    return (
      <WagmiProvider config={config}>
        <IntegrationWalletBridge>{children}</IntegrationWalletBridge>
      </WagmiProvider>
    );
  }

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
