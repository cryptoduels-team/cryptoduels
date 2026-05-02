---
name: ronin-waypoint-integration
description: >-
  Ronin Waypoint (keyless wallet) integration for CryptoDuels.
  Setup with tanto-widget keylessWalletConfig, Trial Mode limits
  (200 users, 50 RON), production upgrade via Developer Console,
  fiat on-ramp deposit SDK, Gas Sponsoring program configuration,
  backend JWT validation (JWKS endpoint, 6-week key rotation),
  Headless SDK delegation with client shards,
  Ronin L2 OP Stack migration impact, and Waypoint vs Ronin Wallet differences.
  Triggers on Waypoint, keyless, social login, Gas Sponsoring,
  fiat on-ramp, trial mode, Developer Console, JWKS, keylessWalletConfig,
  HeadlessClient, delegationAuthorize.
trigger: "cuando se integra Ronin Waypoint o se configura Gas Sponsoring"
scope: frontend
auto_invoke:
  - "Integrating Ronin Waypoint keyless wallet"
  - "Configuring Gas Sponsoring for Waypoint users"
  - "Setting up fiat on-ramp deposit flow"
  - "Validating Waypoint JWT tokens on backend"
  - "Headless SDK delegation authorize"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/wallet/**"
    - "**/auth/**"
    - "**/*waypoint*"
    - "**/*tanto*"
  priority: 75
  verified: "2026-05-01"
  last_refresh: "2026-05-01"
---

> **Verificado 2026-05-01** (refresh mensual `web3`): tanto-widget en `0.0.4` (sin breaking changes en `keylessWalletConfig` durante abril 2026), Trial Mode limits sin cambios (200 users / 50 RON), production upgrade sigue en 1 working day. **Aclaracion conceptual añadida**: Waypoint usa MPC (no ERC-4337) — el address es EOA estandar, no smart contract wallet. Ver §16 (Waypoint vs Account Abstraction) y §17 (ERC-1271 y SIWE compatibility).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/waypoint-examples.md` — load only when implementing Waypoint SDK code (keylessWalletConfig, JWKS validation, fiat on-ramp, headless delegation)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Ronin Waypoint Integration

## 1. What is Waypoint

Ronin Waypoint (formerly Mavis ID, rebranded August 2024) is a keyless wallet (MPC-based) plus Sky Mavis account system. Users authenticate via email, Google, Apple, or Facebook — no seed phrase, no browser extension required. Two key shards: one on the user's device, one on Sky Mavis servers. The private key is never fully assembled.

For CryptoDuels: Waypoint dramatically lowers onboarding friction for non-crypto users who want to enter a duel without installing the Ronin Wallet extension.

## 2. Waypoint vs Ronin Wallet

| Feature | Ronin Waypoint (Keyless) | Ronin Wallet (Seed Phrase) |
|---------|--------------------------|----------------------------|
| Login method | Email / Google / Apple / Facebook | Secret recovery phrase |
| Private key accessible | No | Yes |
| Seed phrase required | No | Yes |
| Exportable to other wallets | No | Yes |
| Browser extension required | No | Yes (or mobile app) |
| Mobile support | Native via SDK | Ronin Wallet app |
| Gas Sponsoring eligible | Yes | No |
| In-app transaction UX | Popup (no redirect) | Extension popup or WalletConnect |
| Custodial model | Semi-custodial (MPC shards) | Self-custodial |
| Same address as extension wallet | No — distinct address | Yes |

> **Critical gotcha:** A user's Waypoint address and their Ronin Wallet (seed phrase) address are DIFFERENT even for the same Sky Mavis account. Balances are separate.

## 3. CryptoDuels Use Case

- Waypoint = onboarding path for casual/new users (social login -> get address -> deposit USDC -> duel)
- Ronin Wallet = power users with existing Ronin presence
- Both connect via `@sky-mavis/tanto-widget` — single integration surface
- Gas Sponsoring via Waypoint: CryptoDuels operator sponsors gas so players never need RON to join duels

## 4. Setup with tanto-widget

Install:
```bash
pnpm add wagmi viem@2.x @tanstack/react-query @sky-mavis/tanto-widget
```

Configure (see `references/waypoint-examples.md` -> `waypoint-config.ts` for full annotated version):

```ts
import { getDefaultConfig } from '@sky-mavis/tanto-widget';
import { ronin, saigon } from 'viem/chains';

const config = getDefaultConfig({
  appMetadata: {
    appName: 'CryptoDuels',
    appIcon: 'https://cryptoduels.gg/icon.png',
    appDescription: 'P2P duels on Ronin',
    appUrl: 'https://cryptoduels.gg',
  },
  keylessWalletConfig: {
    clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
    chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID),       // 2020 or 202601
    waypointOrigin: 'https://waypoint.roninchain.com',
    popupCloseDelay: 1000,
  },
  chains: [ronin, saigon],
});
```

### keylessWalletConfig Parameters

| Param | Required | Notes |
|-------|----------|-------|
| `clientId` | Yes | From Developer Console — CLIENT ID (PROJECT ID) |
| `chainId` | Yes | `2020` mainnet, `202601` Saigon testnet |
| `waypointOrigin` | No | Defaults to `https://waypoint.roninchain.com` |
| `popupCloseDelay` | No | ms before popup auto-closes after transaction |
| `enable` | No | Default `true`; set `false` to disable Waypoint connector |

### Additional getDefaultConfig Options

| Option | Notes |
|--------|-------|
| `walletConnectConfig.projectId` | WalletConnect project ID for deep links (optional) |
| `coinbaseWalletConfig.enable` | Default `false`; enable Coinbase Wallet connector |
| `initialChainId` | Default chain ID to connect (2020 or 202601) |
| `multiInjectedProviderDiscovery` | Default `true`; EIP-6963 multi-provider detection |

### Provider Wrap

```tsx
<WagmiProvider config={config}>
  <QueryClientProvider client={queryClient}>
    <TantoProvider config={{ hideConnectSuccessPrompt: true }}>
      {children}
    </TantoProvider>
  </QueryClientProvider>
</WagmiProvider>
```

### Environment Variables (add to `apps/web/`)

```
NEXT_PUBLIC_WAYPOINT_CLIENT_ID=<from-developer-console>
```

### Next.js + pnpm Build Issue

When using Next.js with pnpm, WalletConnect optional dependencies (`pino-pretty`, `lokijs`, `encoding`) cause `Can't resolve` errors. Fix in `next.config.ts`:

```ts
const nextConfig = {
  webpack: (config) => {
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    return config;
  },
};
```

## 5. Web SDK Variants

Two SDK paths exist for different integration depths:

### Standard SDK (via tanto-widget)

CryptoDuels primary path. `@sky-mavis/tanto-widget` wraps `@sky-mavis/waypoint` internally. Users connect through the widget UI — Wagmi hooks work normally after connection.

### Headless SDK (advanced — `@sky-mavis/waypoint` direct)

For custom auth flows or delegated wallet interactions outside the widget. Provides `HeadlessClient` and `delegationAuthorize` for fine-grained control.

```ts
import { delegationAuthorize } from '@sky-mavis/waypoint';

const result = await delegationAuthorize({
  mode: 'popup',  // or 'redirect'
  clientId: '<YOUR_CLIENT_ID>',
  scopes: ['openid', 'email', 'profile', 'wallet'],
});
```

### Authorization Scopes

| Scope | Effect |
|-------|--------|
| `openid` | Required — returns ID token |
| `email` | Include email in token claims |
| `profile` | Include profile info |
| `wallet` | **User must create/connect keyless wallet**. If omitted, user can skip wallet creation — useful for auth-only flows |

### Client Shard Persistence (Headless)

After `delegationAuthorize`, save `clientShard` to `localStorage` and `token` to `sessionStorage`. This enables reconnecting to the keyless wallet without re-authorization:

```ts
sessionStorage.setItem('waypoint-token', result.token);
localStorage.setItem('waypoint-shard', result.clientShard);

// Reconnect later:
headlessClient.connect({
  waypointToken: sessionStorage.getItem('waypoint-token'),
  clientShard: localStorage.getItem('waypoint-shard'),
});
```

### Redirect Mode

For redirect authorization, pass `redirectUrl` and `state` (CSRF protection):

```ts
delegationAuthorize({
  mode: 'redirect',
  clientId: '<YOUR_CLIENT_ID>',
  redirectUrl: 'https://cryptoduels.gg/auth/callback',
  state: crypto.randomUUID(),
  scopes: ['openid', 'wallet'],
});
// Parse result on callback page with parseRedirectUrlWithShard()
```

> **CryptoDuels decision:** Use tanto-widget (Standard) for MVP. Headless SDK reserved for future custom flows (e.g., in-game re-auth without full popup).

## 6. Trial Mode

Projects start in Trial Mode automatically — no approval needed.

| Limit | Value |
|-------|-------|
| Max users (keyless wallet connections) | 200 |
| Max total gas transaction volume | 50 RON |
| Approval required | No |
| Good for | Testnet / development / early beta |

Trial Mode limits are **silent** — the 201st user gets an error with no user-facing message unless you handle it. Monitor usage in Developer Console.

## 7. Production Upgrade

1. Developer Console -> your project -> **Request Upgrade**
2. Fill **Reason** field (describe CryptoDuels, expected user volume, duel mechanics)
3. Submit — Sky Mavis reviews within **1 working day**
4. After approval: unlimited users, unlimited gas cap
5. Ensure redirect URIs and origin URIs are registered and share them with your Sky Mavis contact for allowlisting

**Required Console setup:**
- Wallet > Wallet & Authentication -> Initialize
- Set Redirect URI: `https://cryptoduels.gg/auth/callback` (and `http://localhost:3000/auth/callback` for dev)
- Set Origin URI: `https://cryptoduels.gg`
- Token Expire Duration: `3600` seconds (1 hour recommended)

## 8. Gas Sponsoring

CryptoDuels operator sponsors gas so Waypoint users never need RON to submit duel transactions.

### Types

| Type | Funded by | Who configures |
|------|-----------|---------------|
| Global | Ronin | Ronin (5 free txs per new user) |
| Local Studio | Studio + Ronin jointly (50/50 or studio 100%) | Studio via Ronin template |

### How Sponsored Transactions Work

Sponsored transactions involve **two signatures**: the user's and the sponsor's. From the user's perspective, the transaction appears gas-free. Ronin Waypoint automatically checks eligibility when the user submits a transaction:

1. Check Local Studio sponsorship eligibility first
2. Fall back to Global sponsorship if local not eligible
3. Fall back to user pays if neither applies

If payer wallet balance < 0.02 RON -> falls back to global sponsorship automatically.

### How to Apply (Local Studio)

1. Contact Sky Mavis partner/developer support
2. Submit template specifying:
   - Number of transactions to sponsor
   - `CryptoDuels Vault` contract address
   - Function names to cover (e.g., `depositUSDC`, `withdraw`)
   - Sponsorship start/end dates
3. Ronin allowlists those contract + function combinations
4. Fund a payer wallet (Ronin provides one or studio uses own)

### CryptoDuels Gas Sponsoring Scope

Cover these functions on the Vault contract:
- `depositUSDC()` — first-time deposits remove friction
- Withdrawals are user-initiated on-chain — consider sponsoring `withdraw()`

> Note: `createDuel` is submitted by the operator wallet, not the Waypoint user — Gas Sponsoring only covers Waypoint user transactions, not direct contract calls from the backend.

## 9. Fiat On-Ramp

Allow users to buy RON/USDC with credit card directly inside CryptoDuels.

Package: `@sky-mavis/waypoint` (separate from `tanto-widget`)

```bash
pnpm add @sky-mavis/waypoint
```

```ts
import { Deposit } from '@sky-mavis/waypoint/deposit';

const deposit = new Deposit({ clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID! });
deposit.start();  // opens modal — Transak, Ramp, MoonPay, Onmeta
```

Supported providers: Transak, Ramp Network, MoonPay, Onmeta.

**When to show:** After Waypoint connects but before the user has enough USDC to enter a duel tier. Check `vaultBalance < selectedTierAmount` and surface a "Buy USDC" button.

See `references/waypoint-examples.md` -> `waypoint-deposit.tsx` for full React component.

## 10. JWT Validation (Backend)

After Waypoint social login, an ID token (JWT) is issued. The backend must validate it.

| Property | Value |
|----------|-------|
| JWKS endpoint | `https://waypoint.roninchain.com/.well-known/jwks.json` |
| Issuer | `https://id.skymavis.com` |
| Audience | Your Client ID from Developer Console |
| Algorithm | EC P-256 (keys have `"kty":"EC"`, `"crv":"P-256"`) |
| Key rotation | Every 6 weeks |
| Previous key grace period | 7 days post-rotation |

### Node.js Quick Reference (jwks-rsa + jsonwebtoken)

```ts
import jwksClient from 'jwks-rsa';
import jwt from 'jsonwebtoken';

const client = jwksClient({
  jwksUri: 'https://waypoint.roninchain.com/.well-known/jwks.json',
  cache: true,
  cacheMaxAge: 12 * 60 * 60 * 1000,  // 12h — rotate before 7-day grace expires
});
```

Full implementation in `references/waypoint-examples.md` -> `waypoint-jwt-validator.ts`.

### Key Rotation Handling

- Libraries (`jwks-rsa`, `go-oidc`, `PyJWKClient`) cache JWKS internally and re-fetch on `kid` mismatch
- Set cache TTL < 7 days to ensure rotation is picked up before old key expires
- Monitor for `JsonWebTokenError: invalid signature` — indicates missed rotation

## 11. Authentication Flow

Waypoint auth is OAuth/OIDC — **not SIWE (EIP-4361)**. These are two separate auth systems in CryptoDuels:

| Auth Type | Protocol | Token | Backend Endpoint |
|-----------|----------|-------|-----------------|
| Waypoint | OAuth/OIDC | JWT ID token | `POST /auth/waypoint` |
| Ronin Wallet | SIWE (EIP-4361) | Signed message | `POST /auth/siwe` |

Both result in the same backend session with a Ronin address. Use Waypoint address from JWT `sub` field.

Flow:
1. User clicks "Connect" in tanto-widget -> chooses Waypoint
2. Popup opens at `waypoint.roninchain.com` -> social login
3. Waypoint redirects back with `id_token` (JWT)
4. Frontend sends `id_token` to `POST /api/auth/waypoint`
5. Backend validates JWT (JWKS), extracts address from `sub`
6. Backend creates session, returns access token
7. Frontend uses access token for WS auth and API calls

Full flow in `references/waypoint-examples.md` -> `waypoint-auth-flow.ts`.

## 12. Ronin L2 Migration Impact

Ronin is migrating from an Ethereum sidechain to an Ethereum L2 using OP Stack. Timeline:

| Event | Date | Chain ID |
|-------|------|----------|
| Saigon Testnet L2 migration | February 5, 2026 (block 45,528,550) | Changed 2021 -> **202601** |
| Ronin Mainnet L2 migration | Q1-Q2 2026 (planned) | Stays **2020** |

### Impact on CryptoDuels Waypoint Integration

- **chainId in keylessWalletConfig**: No change needed for mainnet (stays 2020). Testnet already uses 202601.
- **Block range queries**: `eth_getLogs` cannot span L1 and L2 ranges in a single call post-migration. Must target either L1 or L2 block range explicitly.
- **Performance**: L2 block times 100-200ms (15x faster than current). Gas costs may change.
- **RON remains gas token**: No changes to Gas Sponsoring mechanics.
- **SDK compatibility**: Waypoint SDK works on both L1 and L2 Ronin — no SDK update needed for the migration itself.

## 13. Gotchas

| Gotcha | Impact | Mitigation |
|--------|--------|-----------|
| Trial Mode limit is silent | 201st user sees generic error | Monitor Console; show "beta capacity" message |
| Waypoint address != Ronin Wallet address | Same Sky Mavis account has 2 different addresses | Store address from JWT/connector, never derive cross-type |
| Redirect URI must match exactly | Auth fails silently with CORS-like error | Register both prod and localhost URIs in Console |
| JWKS cache invalidation | Old key expires after 7 days post-rotation | Set cache TTL <= 3 days; log `kid` mismatches |
| Gas Sponsoring only covers Waypoint txs | `createDuel` (operator-submitted) is NOT covered | Operator pays its own gas; only user-signed txs are sponsored |
| `ronin:` prefix required for deposit address | Ramp provider address input fails without it | Prepend `ronin:` to `address` before passing to `Deposit.start()` |
| `clientId` required for `createAccountOnConnect` | Referral tracking breaks | Always pass `clientId` to `TantoProvider` config |
| Token expiry default is 1 hour | Long duel sessions may expire mid-game | Implement silent re-auth before expiry; use refresh tokens |
| Next.js + pnpm `pino-pretty` error | Build fails on WalletConnect optional deps | Add webpack externals for `pino-pretty`, `lokijs`, `encoding` |
| `wallet` scope omission | User authenticates but has no keyless wallet | Always include `wallet` scope for CryptoDuels (USDC deposits need it) |
| Client shard loss | User must re-authorize from scratch | Persist `clientShard` in localStorage (Headless SDK only) |

## 14. Anti-Patterns

| Anti-Pattern | Why Wrong | Correct Approach |
|-------------|-----------|-----------------|
| Treating Waypoint address as same as linked Ronin Wallet | They are distinct addresses with separate balances | Always use address from the active connector |
| Hardcoding `waypointOrigin` to a URL that may change | Breaks on SDK updates | Use the default (omit) or pull from env var |
| Fetching JWKS on every request | Rate limits + latency | Use `jwks-rsa` with `cache: true` |
| Skipping audience validation in JWT verify | Security: any Waypoint JWT accepted | Always validate `audience === clientId` |
| Launching Gas Sponsoring without contract allowlisting | Sponsorship silently not applied | Submit contract + function names to Ronin first |
| Calling `createDuel` via Waypoint user | Wrong architecture: operator submits `createDuel` | Operator backend submits; Waypoint user only deposits/withdraws |
| Using `@sky-mavis/tanto-connect` for new projects | Older API, less features | Use `@sky-mavis/tanto-widget` (current, Wagmi v2) |
| Showing fiat on-ramp before wallet connects | No address to send funds to | Gate deposit widget behind connected Waypoint address |
| Using `yarn` or `npm` for installs | Project convention is pnpm | Always use `pnpm add` |
| Querying eth_getLogs across L1/L2 boundary | Returns incomplete data post-migration | Split queries by block range (L1 vs L2) |

## 16. Waypoint vs Account Abstraction (ERC-4337)

> **Aclaracion clave 2026**: Aunque la industria habla de "smart wallets" y account abstraction (ERC-4337) como sinonimos de keyless, **Waypoint NO es ERC-4337**. Confundirlos lleva a decisiones de arquitectura incorrectas.

| Caracteristica | Waypoint (MPC) | ERC-4337 (Account Abstraction) |
|----------------|----------------|--------------------------------|
| Modelo de cuenta | EOA estandar (single signer) | Smart contract account |
| Mecanismo "keyless" | MPC: 2 shards (device + Sky Mavis) | Smart contract con logica de validacion programable |
| Address on-chain | EOA address (`0x...`) — indistinguible de wallet con seed | Contract address — `eth_getCode != "0x"` |
| Firma de tx | ECDSA secp256k1 (post-MPC reconstruction) | UserOperation firmado, validado via `validateUserOp` |
| Gas sponsoring | Via Ronin Gas Sponsoring (custom Sky Mavis system) | Via Paymaster contract estandar (ERC-4337) |
| Session keys | No nativo (auth re-required) | Si — feature core de AA |
| Recovery social | Si (via Sky Mavis account) | Si (via guardian system on-chain) |
| Atomic batching | No (cada tx es individual) | Si (multiples calls en un UserOp) |
| Bundler / EntryPoint | No aplica | Requiere infra ERC-4337 (no existe en Ronin actualmente) |

### Estado de ERC-4337 en Ronin (2026)

- Ronin **no tiene EntryPoint contract oficial** desplegado en mainnet ni infraestructura de bundlers a 2026-05-01
- Account abstraction en juegos Ronin (citado por Sky Mavis) se refiere a **session keys via Waypoint Gas Sponsoring**, NO a ERC-4337 estandar
- EIP-7702 (Pectra hardfork mayo 2025) permitiria que EOAs ejecuten codigo smart contract temporalmente — Ronin L2 (post-hardfork 12 mayo 2026) podria habilitarlo, pero **Waypoint no lo usa actualmente**
- Glamsterdam (Q2 2026 en Ethereum) eleva AA a nivel protocolo — sin impacto inmediato en Ronin

### CryptoDuels: por que Waypoint es suficiente

Para CryptoDuels MVP no necesitamos ERC-4337:
1. **Gas sponsoring** ya cubierto via Ronin Local Studio program (Waypoint nativo)
2. **Session keys** no requeridas: el operator firma `createDuel`, no el usuario
3. **Atomic batching** no critico: deposito + duelo son operaciones separadas por diseno (UX)
4. **Recovery social** ya incluido via Sky Mavis account

Adoptar ERC-4337 ahora seria **complejidad sin valor agregado** — Waypoint resuelve el 95% del problema de UX a costo cero.

## 17. ERC-1271 y SIWE Compatibility

ERC-1271 es el estandar para que **smart contract wallets** firmen mensajes (vs EOAs que usan ECDSA). SIWE (EIP-4361) explicitamente requiere ERC-1271 cuando el firmante es un smart contract.

### Waypoint NO requiere ERC-1271

Como Waypoint es **EOA estandar** (post-MPC reconstruction), las firmas son ECDSA secp256k1 normales. El backend SIWE las verifica con `ecrecover` igual que cualquier wallet con seed phrase:

```ts
// Backend SIWE verification — Waypoint funciona sin codigo especial
import { verifyMessage } from 'viem';

const valid = await verifyMessage({
  address: waypointAddress,    // EOA address del JWT sub
  message: siweMessage,
  signature: signatureFromWaypointPopup,
});
// No hay rama if-smart-contract: ecrecover suficiente
```

### Cuando ERC-1271 entra en juego

Solo si CryptoDuels integrara **Gnosis Safe multisig** (ver `gnosis-safe-multisig` skill) como wallet de jugador:
- viem expone `verifyMessage` que automaticamente detecta `eth_getCode != "0x"` y delega a `isValidSignature`
- Para Waypoint: esta deteccion es no-op (es EOA), zero overhead

### Decision CryptoDuels MVP

- Backend SIWE usa `viem.verifyMessage` directamente — funciona para Waypoint, Ronin Wallet seed, y futuro Safe sin cambios
- NO implementar logica custom ERC-1271 hasta tener requisito real (multisig players)
- Documentar este punto evita gastar 2-3 dias debuggeando "por que SIWE funciona con Waypoint sin ERC-1271"

## 18. Reference Map

| File | Contents |
|------|----------|
| `references/waypoint-examples.md` | Full code: config, JWT validator, deposit component, auth flow, headless delegation |
| `../frontend-web3/SKILL.md` | Wagmi v2 hooks, USDC approval, vault interactions |
| `../siwe-authentication/SKILL.md` | SIWE flow for Ronin Wallet users |
| `../deploy-ronin/SKILL.md` | Contract addresses, Saigon testnet, Sourcify |
| `../gnosis-safe-multisig/SKILL.md` | ERC-1271 verification context (only if Safe wallets adopted) |

**Official docs:**
- Setup: https://docs.skymavis.com/mavis/ronin-waypoint/guides/get-started
- JWT validation: https://docs.skymavis.com/mavis/ronin-waypoint/guides/validate-token
- Gas sponsoring: https://docs.skymavis.com/mavis/ronin-waypoint/guides/sponsor-gas
- Deposit SDK: https://docs.skymavis.com/mavis/ronin-waypoint/reference/web-utilities-sdk
- tanto-widget: https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget
- Web Standard SDK: https://docs.skymavis.com/mavis/ronin-waypoint/reference/web-sdk/web-standard
- Headless SDK: https://docs.skymavis.com/mavis/ronin-waypoint/reference/web-sdk/web-headless/connect
- Ronin L2 migration: https://roninchain.com/blog/posts/ronins-homecoming-to-ethereum
