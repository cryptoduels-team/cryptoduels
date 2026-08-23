'use client';

import { darkTheme, TantoProvider } from '@sky-mavis/tanto-widget';
import type { ReactNode } from 'react';
import { WagmiProvider } from 'wagmi';
import { CHAIN_ID } from '@/contracts/addresses';
import { getWagmiConfig, IS_INTEGRATION } from '@/wallet/config/wagmi';
import { IntegrationWalletBridge } from '@/wallet/providers/IntegrationWalletBridge';
import { Web3WalletBridge } from '@/wallet/providers/Web3WalletBridge';

/**
 * Dark theme matching CryptoDuels shadcn/ui design tokens. Tanto Widget's
 * darkTheme() requires raw CSS color values — CSS variables are not supported
 * in this JS config API. This oklch value matches --accent.
 */
const tantoTheme = darkTheme({
  buttonPrimaryBackground: 'oklch(0.71 0.097 111.7)', // --accent equivalent
  modalBorderRadius: '0.75rem',
});

const waypointClientId = process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ?? '';

/**
 * Web3Provider — composition root for the real-wallet stack.
 *
 * Wraps WagmiProvider + TantoProvider and selects which bridge populates
 * WalletContext based on `IS_INTEGRATION`. The bridges live in their own
 * files (IntegrationWalletBridge / Web3WalletBridge) so they can be tested
 * in isolation; this file is intentionally thin (composition only, no logic).
 *
 * QueryClientProvider is provided by QueryProvider in layout.tsx, which wraps
 * WalletShell (and thus this component). Wagmi v2 reuses the existing TanStack
 * Query client from the nearest ancestor QueryClientProvider.
 *
 * This component is loaded via dynamic import with { ssr: false } from
 * WalletShell.tsx, ensuring tanto-widget and wagmi never execute on the server.
 */
export function Web3Provider({ children }: { children: ReactNode }) {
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
