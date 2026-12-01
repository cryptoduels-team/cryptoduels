# Waypoint Code Examples

> **ESTADO 2026-11-17: Waypoint está retirado (plazo vencido 2026-10-16).** Estos ejemplos son **patrón de referencia**, no código a copiar:
> - `waypoint-jwt-validator.ts` y `waypoint-headless-delegation.ts` describen un backend que ya no existe (`apps/worker/src/auth/waypoint.ts` se borró el 2026-11-01).
> - `waypoint-config.ts` / `waypoint-deposit.tsx` sirven solo para leer la forma de la configuración de `tanto-widget` (modal de conexión + fiat on-ramp), no para keyless.
> - La ruta keyless vigente es Privy directo (SKILL.md §5).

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
// Implementado en apps/web/next.config.mjs (bloque webpack) — requisito del
// troubleshooting oficial para Next.js + pnpm + WalletConnect (2026-12-01,
// fuente: https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget)
config.resolve.fallback = {
  ...config.resolve.fallback,
  fs: false,
  net: false,
  tls: false,
};
config.externals.push('pino-pretty', 'lokijs', 'encoding');
```

---

## waypoint-jwt-validator.ts — RETIRADO (patrón histórico)

Backend JWT validation with **`jose`** (`createRemoteJWKSet` + `jwtVerify`). This is the implemented project pattern in `apps/worker/src/auth/waypoint.ts` — the worker uses `jose@^6.2.10`, NOT `jwks-rsa`/`jsonwebtoken` (do not install those; `jose` is already in `apps/worker/package.json`). Latest `6.2.12` adds JWKS dedup and AES-GCM performance optimizations — no API breaks, beneficial for concurrent player authentication under load.

```ts
// apps/worker/src/auth/waypoint.ts
import { createRemoteJWKSet, type JWTPayload, jwtVerify } from 'jose';
import { logger } from '../logger.js';

const WAYPOINT_JWKS_URI = 'https://waypoint.roninchain.com/.well-known/jwks.json';
const WAYPOINT_ISSUER = 'https://id.skymavis.com';

export interface WaypointPayload extends JWTPayload {
  /** Ronin address of the authenticated user (0x-prefixed) */
  sub: string;
  /** Optional Ronin address claim when present in the token */
  roninAddress?: string;
}

export class WaypointValidator {
  private jwks;

  constructor(private readonly clientId: string) {
    // jose auto-caches keys; cooldownDuration = min interval between refreshes,
    // keeping rotation pick-up well under the 7-day grace period
    this.jwks = createRemoteJWKSet(new URL(WAYPOINT_JWKS_URI), {
      cooldownDuration: 30_000,
    });
  }

  /**
   * Validates a Ronin Waypoint ID token and returns the decoded payload.
   * Throws on invalid token, expired token, or key mismatch.
   */
  async verify(token: string): Promise<WaypointPayload> {
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: WAYPOINT_ISSUER,
        audience: this.clientId, // Developer Console CLIENT ID — never omit
        clockTolerance: '60s',
      });

      if (!payload.sub) {
        throw new Error('Waypoint JWT missing sub claim');
      }

      return payload as WaypointPayload;
    } catch (err) {
      if (err instanceof Error && err.message.includes('no applicable key found')) {
        logger.warn('waypoint:jwt_key_rotation', { error: err.message });
        throw new Error('JWKS key mismatch — possible key rotation or forged token');
      }
      throw err;
    }
  }
}
```

> **jose 6.2.10 (2026-08-21)** enforces explicit verification policies, rejects invalid duration inputs, requires verification key metadata in JWKS, and rejects empty protected headers / invalid JWE AAD members — stricter, not API-breaking ([release notes](https://github.com/panva/jose/releases/tag/v6.2.10)). **jose 6.2.12 (2026-09-05)** adds performance optimizations: AES-GCM without copy, JWKS pending import dedup, single-signature JWS encoding, native encoding — all without API breaks ([release notes](https://github.com/panva/jose/releases/tag/v6.2.12)). The validator above already passes `issuer`, `audience` and `clockTolerance` explicitly, satisfying the new requirements. After any jose bump, re-run `apps/worker/src/auth/waypoint.test.ts` (it mocks `createRemoteJWKSet`/`jwtVerify`).

### Usage in Worker Auth Route

```ts
// apps/worker/src/auth/routes.ts
import { WaypointValidator } from './waypoint.js';

// Instantiated only when WAYPOINT_CLIENT_ID is set (see env-validator.ts);
// otherwise Waypoint auth stays disabled (fail-closed).
const validator = new WaypointValidator(process.env.WAYPOINT_CLIENT_ID!);

router.post('/auth/waypoint', async (req, res) => {
  const { idToken } = req.body as { idToken: string };

  if (!idToken) {
    return res.status(400).json({ error: 'idToken required' });
  }

  try {
    const payload = await validator.verify(idToken);
    const address = payload.sub.toLowerCase(); // Ronin address (0x-prefixed)

    // Create session — same structure as SIWE auth
    const session = await createSession({ address, authMethod: 'waypoint' });

    return res.json({ accessToken: session.token, address });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired Waypoint token' });
  }
});
```

**Deps:** `"jose": "^6.2.10"` — already installed in `apps/worker`. Latest `6.2.12` recommended for JWKS dedup under concurrent load. No extra install needed.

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

## waypoint-headless-delegation.ts — RETIRADO (Waypoint no firma)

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
