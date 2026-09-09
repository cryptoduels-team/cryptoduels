# Tanto Widget Setup — Full Reference

## Installation

```bash
npm install @sky-mavis/tanto-widget @sky-mavis/tanto-wagmi wagmi viem @tanstack/react-query siwe
```

## Wagmi Config with getDefaultConfig

```typescript
// apps/web/src/lib/wagmi.ts
import { getDefaultConfig } from "@sky-mavis/tanto-widget";
import { ronin, saigon } from "viem/chains";

export const wagmiConfig = getDefaultConfig({
  appMetadata: {
    appName: "CryptoDuels",
    appIcon: "/logo.svg",
    appUrl: "https://cryptoduels.gg",
  },
  keylessWalletConfig: {
    chainId: 2020,
    clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
    waypointOrigin: "https://waypoint.roninchain.com",
    enable: true,
  },
  walletConnectConfig: {
    projectId: process.env.NEXT_PUBLIC_WC_PROJECT_ID!,
    enable: true,
  },
  chains: [ronin, saigon],
  initialChainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? "2020"),
});
```

## Provider Tree

```tsx
// apps/web/src/app/providers.tsx
"use client";

import { TantoProvider } from "@sky-mavis/tanto-widget";
import "@sky-mavis/tanto-widget/dist/style.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { WagmiProvider } from "wagmi";
import { wagmiConfig } from "@/lib/wagmi";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <TantoProvider
          config={{
            clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
            initialChainId: 2020,
          }}
        >
          {children}
        </TantoProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
```

## Layout Integration

```tsx
// apps/web/src/app/layout.tsx (Server Component)
import { Providers } from "./providers";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
```

## Next.js Config — Webpack Fix

WalletConnect and Waypoint dependencies require Node.js polyfill exclusions:

```typescript
// next.config.ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  webpack: (config) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
    };
    config.externals.push("pino-pretty", "lokijs", "encoding");
    return config;
  },
};

export default nextConfig;
```

## Custom Connect Button with RNS

```tsx
// apps/web/src/components/wallet-button.tsx
"use client";

import { TantoConnectButton, useRnsName } from "@sky-mavis/tanto-widget";
import { useAccount, useDisconnect } from "wagmi";

export function WalletButton() {
  const { address, isConnected } = useAccount();
  const { data: rnsName } = useRnsName({ address });
  const { disconnect } = useDisconnect();

  if (!isConnected) {
    return <TantoConnectButton label="Connect Wallet" />;
  }

  return (
    <button onClick={() => disconnect()}>
      {rnsName ?? `${address?.slice(0, 6)}...${address?.slice(-4)}`}
    </button>
  );
}
```

## Dark Mode Theming

Match Tanto Widget modal with shadcn/ui dark theme:

```tsx
import { TantoProvider, darkTheme } from "@sky-mavis/tanto-widget";

const theme = darkTheme({
  mode: "dark",
  buttonPrimaryBackground: "oklch(0.71 0.097 111.7)", // Match shadcn accent
  modalBorderRadius: "0.75rem",
});

// In providers.tsx:
<TantoProvider theme={theme} config={...}>
  {children}
</TantoProvider>
```

## Environment Variables

```env
# .env.local
NEXT_PUBLIC_WAYPOINT_CLIENT_ID=your-waypoint-client-id
NEXT_PUBLIC_WC_PROJECT_ID=your-walletconnect-project-id
NEXT_PUBLIC_CHAIN_ID=2020
```

- Waypoint Client ID: obtain from Ronin Developer Console
- WalletConnect Project ID: obtain from cloud.walletconnect.com
- Waypoint Trial Mode: max 200 users, 50 RON total — request upgrade early

## SSR Hydration (Optional)

For SSR-safe wallet state persistence:

```tsx
import { cookieToInitialState } from "wagmi";
import { headers } from "next/headers";

// In Server Component (layout.tsx):
const headersList = await headers();
const initialState = cookieToInitialState(wagmiConfig, headersList.get("cookie"));

<Providers initialState={initialState}>{children}</Providers>

// In providers.tsx:
<WagmiProvider config={wagmiConfig} initialState={initialState}>
```
