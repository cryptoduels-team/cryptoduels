'use client';

import type { ReactNode } from 'react';
import { WagmiProvider } from 'wagmi';
import { TantoProvider, darkTheme } from '@sky-mavis/tanto-widget';
import { wagmiConfig } from '@/lib/wagmi';
import { CHAIN_ID } from '@/contracts/addresses';

/**
 * Dark theme matching CryptoDuels shadcn/ui design tokens.
 * Customizes Tanto Widget modal to blend with the app's visual language.
 */
const tantoTheme = darkTheme({
  buttonPrimaryBackground: 'oklch(0.71 0.097 111.7)',
  modalBorderRadius: '0.75rem',
});

const waypointClientId = process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ?? '';

interface Web3ProviderProps {
  children: ReactNode;
}

/**
 * Web3Provider — wraps WagmiProvider + TantoProvider.
 *
 * QueryClientProvider is already provided by QueryProvider in layout.tsx,
 * so we do NOT duplicate it here. Wagmi v2 reuses the existing TanStack Query
 * client from the nearest QueryClientProvider.
 */
export function Web3Provider({ children }: Web3ProviderProps) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <TantoProvider
        theme={tantoTheme}
        config={{
          clientId: waypointClientId,
          initialChainId: CHAIN_ID,
        }}
      >
        {children}
      </TantoProvider>
    </WagmiProvider>
  );
}
