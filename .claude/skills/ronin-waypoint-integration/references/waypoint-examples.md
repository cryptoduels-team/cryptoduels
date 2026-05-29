# Waypoint Code Examples

## waypoint-config.ts

Full tanto-widget configuration with Waypoint for CryptoDuels.

```ts
// apps/web/src/wallet/waypoint-config.ts
import { getDefaultConfig } from '@sky-mavis/tanto-widget';
import { ronin, saigon } from 'viem/chains';

const IS_TESTNET = process.env.NEXT_PUBLIC_CHAIN_ID === '202601';

export const wagmiConfig = getDefaultConfig({
  appMetadata: {
    appName: 'CryptoDuels',
    appIcon: 'https://cryptoduels.gg/icon.png',
    appDescription: 'P2P 1v1 duels on Ronin — Coin Flip, Dice, Higher/Lower',
    appUrl: 'https://cryptoduels.gg',
  },
  keylessWalletConfig: {
    // Required: from Ronin Developer Console > Wallet & Authentication > CLIENT ID
    clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
    // Chain: 2020 mainnet, 202601 Saigon testnet
    chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 2020),
    // Defaults to 'https://waypoint.roninchain.com' — explicit for clarity
    waypointOrigin: 'https://waypoint.roninchain.com',
    // ms before the auth popup auto-closes after success
    popupCloseDelay: 1200,
  },
  walletConnectConfig: {
    // WalletConnect project ID (optional but recommended for deep links)
    projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? '',
  },
  // Coinbase Wallet disabled by default — enable if needed
  // coinbaseWalletConfig: { enable: true },
  // Only include both chains when testnet toggle is active
  chains: IS_TESTNET ? [saigon, ronin] : [ronin, saigon],
  initialChainId: IS_TESTNET ? 202601 : 2020,
});
```

### Provider Setup (apps/web/src/app/providers.tsx)

```tsx
'use client';

import { getDefaultConfig, TantoProvider } from '@sky-mavis/tanto-widget';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WagmiProvider } from 'wagmi';
import { wagmiConfig } from '@/wallet/waypoint-config';

const queryClient = new QueryClient();

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <TantoProvider
          config={{
            // Hide the 1.5s success animation — CryptoDuels has its own UX
            hideConnectSuccessPrompt: true,
            // Pass clientId for Ronin Referral Program tracking (optional)
            // createAccountOnConnect: true,  // enable if joining referral program
          }}
        >
          {children}
        </TantoProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
```

### Next.js Config Fix (pnpm + WalletConnect)

```ts
// next.config.ts — fix pino-pretty / lokijs / encoding resolution errors
const nextConfig = {
  webpack: (config: any) => {
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    return config;
  },
};
export default nextConfig;
```

---

## waypoint-jwt-validator.ts

Backend JWT validation using `jwks-rsa` + `jsonwebtoken` (Node.js / apps/worker).

```ts
// apps/worker/src/auth/waypoint-jwt-validator.ts
import jwksClient from 'jwks-rsa';
import jwt, { type JwtPayload } from 'jsonwebtoken';

const JWKS_URI = 'https://waypoint.roninchain.com/.well-known/jwks.json';
const ISSUER = 'https://id.skymavis.com';
// Audience must match your CLIENT ID from Ronin Developer Console
const CLIENT_ID = process.env.WAYPOINT_CLIENT_ID!;

// jwks-rsa caches keys internally — set cacheMaxAge well under the 7-day
// grace period so key rotation is picked up before old key expires.
const jwks = jwksClient({
  jwksUri: JWKS_URI,
  cache: true,
  cacheMaxAge: 3 * 24 * 60 * 60 * 1000, // 3 days in ms
  rateLimit: true,
  jwksRequestsPerMinute: 5,
});

function getSigningKey(header: jwt.JwtHeader): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!header.kid) {
      return reject(new Error('JWT header missing kid'));
    }
    jwks.getSigningKey(header.kid, (err, key) => {
      if (err) return reject(err);
      resolve(key!.getPublicKey());
    });
  });
}

export interface WaypointTokenPayload extends JwtPayload {
  /** Ronin address of the authenticated user (0x-prefixed) */
  sub: string;
  /** Sky Mavis account ID */
  sid?: string;
  /** Email (only if user granted email scope) */
  email?: string;
}

/**
 * Validates a Ronin Waypoint ID token and returns the decoded payload.
 * Throws on invalid token, expired token, or key mismatch.
 */
export async function validateWaypointToken(
  idToken: string,
): Promise<WaypointTokenPayload> {
  const decoded = jwt.decode(idToken, { complete: true });
  if (!decoded || typeof decoded === 'string') {
    throw new Error('Invalid JWT format');
  }

  const signingKey = await getSigningKey(decoded.header);

  return new Promise((resolve, reject) => {
    jwt.verify(
      idToken,
      signingKey,
      {
        issuer: ISSUER,
        audience: CLIENT_ID,
        algorithms: ['ES256'], // EC P-256
      },
      (err, payload) => {
        if (err) return reject(err);
        resolve(payload as WaypointTokenPayload);
      },
    );
  });
}
```

### Usage in Worker Auth Route

```ts
// apps/worker/src/auth/routes.ts
import { validateWaypointToken } from './waypoint-jwt-validator';

router.post('/auth/waypoint', async (req, res) => {
  const { idToken } = req.body as { idToken: string };

  if (!idToken) {
    return res.status(400).json({ error: 'idToken required' });
  }

  try {
    const payload = await validateWaypointToken(idToken);
    const address = payload.sub.toLowerCase(); // Ronin address (0x-prefixed)

    // Create session — same structure as SIWE auth
    const session = await createSession({ address, authMethod: 'waypoint' });

    return res.json({ accessToken: session.token, address });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired Waypoint token' });
  }
});
```

**Install deps:**
```bash
cd apps/worker && pnpm add jwks-rsa jsonwebtoken
cd apps/worker && pnpm add -D @types/jsonwebtoken
```

---

## waypoint-deposit.tsx

Fiat on-ramp component — shown when user's vault balance is below selected duel tier.

```tsx
// apps/web/src/wallet/WaypointDeposit.tsx
'use client';

import { useAccount } from 'wagmi';
import { Deposit } from '@sky-mavis/waypoint/deposit';
import { useCallback } from 'react';

interface Props {
  /** Minimum USDC needed (in display units, e.g. 5.00) */
  minimumUsdc: number;
}

/**
 * Shows a "Buy USDC" button that opens the Waypoint fiat on-ramp modal.
 * Only renders when a Waypoint address is connected.
 *
 * Note: address must use 'ronin:' prefix for the Ramp provider.
 */
export function WaypointDeposit({ minimumUsdc }: Props) {
  const { address, isConnected } = useAccount();

  const handleDeposit = useCallback(() => {
    if (!address) return;

    const deposit = new Deposit({
      clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
    });

    deposit.start({
      // Ramp provider requires 'ronin:' prefix — others accept 0x format
      walletAddress: `ronin:${address.replace(/^0x/, '')}`,
      // Pre-set the amount to cover the duel entry fee
      fiatAmount: minimumUsdc,
      fiatCurrency: 'USD',
      // Suggest USDC as the target asset
      cryptoCurrencyCode: 'USDC',
    });
  }, [address, minimumUsdc]);

  // Only show for connected users
  if (!isConnected || !address) return null;

  return (
    <button
      type="button"
      onClick={handleDeposit}
      className="btn-secondary w-full"
      aria-label={`Buy at least $${minimumUsdc} USDC to enter this duel`}
    >
      Comprar USDC con tarjeta
    </button>
  );
}
```

**Install:**
```bash
cd apps/web && pnpm add @sky-mavis/waypoint
```

### Usage in Duel Lobby

```tsx
// Show deposit button when vault balance is insufficient
{vaultBalanceUsdc < selectedTier.entryAmount && (
  <WaypointDeposit minimumUsdc={selectedTier.entryAmount} />
)}
```

---

## waypoint-auth-flow.ts

Full authentication flow: social login -> JWT -> backend verify -> session.

```ts
// apps/web/src/auth/waypoint-auth.ts
import { type WalletClient } from 'viem';

/**
 * After tanto-widget connects a Waypoint account, extract the ID token
 * and exchange it for a backend session.
 *
 * The ID token is NOT automatically exposed by wagmi/tanto-widget hooks.
 * It must be obtained from the Waypoint SDK event or from the redirect callback.
 */

// --- Option A: Popup mode (waypointOrigin set, no redirect) ---
// The tanto-widget handles the OAuth popup internally.
// After connection, use the address from useAccount() for SIWE-compatible auth,
// OR retrieve the ID token from the Waypoint SDK directly.

// --- Option B: Exchange via backend endpoint ---
// If you use the @sky-mavis/waypoint SDK directly (not via tanto-widget),
// the SDK returns an idToken after authorization.

import Waypoint from '@sky-mavis/waypoint';

interface AuthResult {
  address: string;
  accessToken: string;
}

/**
 * Authenticate with Ronin Waypoint (direct SDK usage — not tanto-widget).
 * Use this for custom auth flows outside of the wallet connection widget.
 */
export async function authenticateWithWaypoint(
  clientId: string,
  redirectUri: string,
): Promise<AuthResult> {
  const waypoint = new Waypoint({
    clientId,
    waypointOrigin: 'https://waypoint.roninchain.com',
  });

  // Opens OAuth popup — resolves with idToken after user authenticates
  const { idToken, address } = await waypoint.authorize({ redirectUri });

  // Exchange ID token for backend session
  const response = await fetch('/api/auth/waypoint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!response.ok) {
    throw new Error('Backend auth failed');
  }

  const { accessToken } = await response.json() as { accessToken: string };
  return { address, accessToken };
}

/**
 * Check if a connected account is a Waypoint (keyless) wallet.
 * Useful to conditionally show Gas Sponsoring status or deposit button.
 *
 * tanto-widget exposes connector type via useAccount().connector.id
 */
export function isWaypointConnector(connectorId: string | undefined): boolean {
  // Waypoint connector ID in tanto-widget
  return connectorId === 'roninWaypoint' || connectorId?.includes('waypoint') === true;
}
```

### Dual Auth Hook (Waypoint + SIWE unified)

```ts
// apps/web/src/auth/use-auth.ts
'use client';

import { useAccount } from 'wagmi';
import { isWaypointConnector } from './waypoint-auth';

/**
 * Returns auth method based on connected connector type.
 * CryptoDuels backend accepts both Waypoint (JWT) and SIWE sessions.
 */
export function useAuthMethod() {
  const { address, connector } = useAccount();

  const isWaypoint = isWaypointConnector(connector?.id);

  return {
    address,
    authMethod: isWaypoint ? 'waypoint' : 'siwe',
    isWaypoint,
    // Show deposit button only for Waypoint users (they may have empty wallet)
    showFiatOnRamp: isWaypoint,
    // Show Gas Sponsoring indicator only for Waypoint users
    isGasSponsored: isWaypoint,
  };
}
```

---

## waypoint-headless-delegation.ts

Headless SDK delegation flow — for advanced custom auth outside tanto-widget.

```ts
// apps/web/src/auth/waypoint-headless.ts
import { delegationAuthorize, HeadlessClient, parseRedirectUrlWithShard } from '@sky-mavis/waypoint';

const CLIENT_ID = process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!;
const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 2020);

/**
 * Authorize via popup — returns token + clientShard for session persistence.
 * The clientShard must be stored in localStorage for reconnect without re-auth.
 */
export async function authorizePopup() {
  const result = await delegationAuthorize({
    mode: 'popup',
    clientId: CLIENT_ID,
    scopes: ['openid', 'email', 'profile', 'wallet'],
  });

  // Persist for reconnect
  sessionStorage.setItem('waypoint-token', result.token);
  localStorage.setItem('waypoint-shard', result.clientShard);

  return result;
}

/**
 * Authorize via redirect — use on mobile or when popups are blocked.
 * Call on button click; parse result on callback page.
 */
export function authorizeRedirect(redirectUrl: string) {
  const state = crypto.randomUUID(); // CSRF protection
  sessionStorage.setItem('waypoint-state', state);

  delegationAuthorize({
    mode: 'redirect',
    clientId: CLIENT_ID,
    redirectUrl,
    state,
    scopes: ['openid', 'email', 'profile', 'wallet'],
  });
}

/**
 * Parse redirect callback URL on the auth callback page.
 * Validates state parameter to prevent CSRF.
 */
export function handleRedirectCallback(url: string) {
  const result = parseRedirectUrlWithShard(url);
  const savedState = sessionStorage.getItem('waypoint-state');

  if (result.state !== savedState) {
    throw new Error('State mismatch — possible CSRF attack');
  }

  sessionStorage.removeItem('waypoint-state');
  sessionStorage.setItem('waypoint-token', result.token);
  localStorage.setItem('waypoint-shard', result.clientShard);

  return result;
}

/**
 * Connect HeadlessClient using saved shard — no re-authorization needed.
 * Returns EIP-1193 provider for use with viem or ethers.
 */
export function reconnectHeadless() {
  const token = sessionStorage.getItem('waypoint-token');
  const shard = localStorage.getItem('waypoint-shard');

  if (!token || !shard) return null;

  const client = new HeadlessClient({
    clientId: CLIENT_ID,
    chainId: CHAIN_ID,
  });

  client.connect({ waypointToken: token, clientShard: shard });

  if (!client.isSignable()) return null;

  // Returns EIP-1193 provider — use with viem createWalletClient
  return client.getProvider();
}
```

---

## tanto-wagmi-config.ts

Low-level Wagmi config without the TantoProvider UI layer. Use when building fully custom UI.

```ts
// apps/web/src/wallet/tanto-wagmi-config.ts
import { roninWallet, waypoint } from '@sky-mavis/tanto-wagmi';
import { ronin, saigon } from 'viem/chains';
import { createConfig, http } from 'wagmi';

const IS_TESTNET = process.env.NEXT_PUBLIC_CHAIN_ID === '202601';

export const config = createConfig({
  chains: IS_TESTNET ? [saigon, ronin] : [ronin, saigon],
  transports: {
    [ronin.id]: http(process.env.NEXT_PUBLIC_RONIN_RPC_URL!),
    [saigon.id]: http(process.env.NEXT_PUBLIC_SAIGON_RPC_URL!),
  },
  // Disable EIP-6963 multi-provider discovery (Ronin wallet handles its own injection)
  multiInjectedProviderDiscovery: false,
  connectors: [
    roninWallet(),
    waypoint({
      clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
      chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 2020),
    }),
  ],
});
```

**Note**: No `TantoProvider` needed — wagmi hooks work directly. Does NOT include UI widget (connect button, modal). Use `useTantoModal` from `tanto-widget` for modal control, or build your own UI with `useConnect` from wagmi.

**Install:**
```bash
pnpm add @sky-mavis/tanto-wagmi wagmi viem @tanstack/react-query
```
