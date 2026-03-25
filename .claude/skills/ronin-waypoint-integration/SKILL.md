---
name: ronin-waypoint-integration
description: >-
  Ronin Waypoint (keyless wallet) integration for CryptoDuels.
  Setup with tanto-widget keylessWalletConfig, Trial Mode limits
  (200 users, 50 RON), production upgrade via Developer Console,
  fiat on-ramp deposit SDK, Gas Sponsoring program configuration,
  backend JWT validation (JWKS endpoint, 6-week key rotation),
  and Waypoint vs Ronin Wallet differences.
  Triggers on Waypoint, keyless, social login, Gas Sponsoring,
  fiat on-ramp, trial mode, Developer Console, JWKS, keylessWalletConfig.
trigger: "cuando se integra Ronin Waypoint o se configura Gas Sponsoring"
scope: frontend
auto_invoke:
  - "Integrating Ronin Waypoint keyless wallet"
  - "Configuring Gas Sponsoring for Waypoint users"
  - "Setting up fiat on-ramp deposit flow"
  - "Validating Waypoint JWT tokens on backend"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/wallet/**"
    - "**/auth/**"
    - "**/*waypoint*"
    - "**/*tanto*"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/waypoint-examples.md` — load only when implementing Waypoint SDK code (keylessWalletConfig, JWKS validation, fiat on-ramp)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Ronin Waypoint Integration

## 1. What is Waypoint

Ronin Waypoint is a keyless wallet (MPC-based) plus Sky Mavis account system. Users authenticate via email, Google, Apple, or Facebook — no seed phrase, no browser extension required. Two key shards: one on the user's device, one on Sky Mavis servers. The private key is never fully assembled.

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

- Waypoint = onboarding path for casual/new users (social login → get address → deposit USDC → duel)
- Ronin Wallet = power users with existing Ronin presence
- Both connect via `@sky-mavis/tanto-widget` — single integration surface
- Gas Sponsoring via Waypoint: CryptoDuels operator sponsors gas so players never need RON to join duels

## 4. Setup with tanto-widget

Install:
```bash
yarn add wagmi viem@2.x @tanstack/react-query @sky-mavis/tanto-widget
```

Configure (see `references/waypoint-examples.md` → `waypoint-config.ts` for full annotated version):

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

## 5. Trial Mode

Projects start in Trial Mode automatically — no approval needed.

| Limit | Value |
|-------|-------|
| Max users (keyless wallet connections) | 200 |
| Max total gas transaction volume | 50 RON |
| Approval required | No |
| Good for | Testnet / development / early beta |

Trial Mode limits are **silent** — the 201st user gets an error with no user-facing message unless you handle it. Monitor usage in Developer Console.

## 6. Production Upgrade

1. Developer Console → your project → **Request Upgrade**
2. Fill **Reason** field (describe CryptoDuels, expected user volume, duel mechanics)
3. Submit — Sky Mavis reviews within **1 working day**
4. After approval: unlimited users, unlimited gas cap
5. Ensure redirect URIs and origin URIs are registered and share them with your Sky Mavis contact for allowlisting

**Required Console setup:**
- Wallet > Wallet & Authentication → Initialize
- Set Redirect URI: `https://cryptoduels.gg/auth/callback` (and `http://localhost:3000/auth/callback` for dev)
- Set Origin URI: `https://cryptoduels.gg`
- Token Expire Duration: `3600` seconds (1 hour recommended)

## 7. Gas Sponsoring

CryptoDuels operator sponsors gas so Waypoint users never need RON to submit duel transactions.

### Types

| Type | Funded by | Who configures |
|------|-----------|---------------|
| Global | Ronin | Ronin (5 free txs per new user) |
| Local Studio | Studio + Ronin jointly | Studio via Ronin template |

### How to Apply (Local Studio)

1. Contact Sky Mavis partner/developer support
2. Submit template specifying:
   - Number of transactions to sponsor
   - `CryptoDuels Vault` contract address
   - Function names to cover (e.g., `createDuel`, `cancelDuel`)
   - Sponsorship start/end dates
3. Ronin allowlists those contract + function combinations
4. Fund a payer wallet (Ronin provides one or studio uses own)

### How It Works (Automatic)

- No extra SDK calls needed — gas vouchers apply automatically when eligible user transacts with allowlisted contract
- Priority: Local Studio sponsorship → Global sponsorship → User pays
- If payer wallet balance < 0.02 RON → falls back to global sponsorship automatically

### CryptoDuels Gas Sponsoring Scope

Cover these functions on the Vault contract:
- `depositUSDC()` — first-time deposits remove friction
- `createDuel()` — operator-submitted (not Waypoint user), so not applicable
- Withdrawals are user-initiated on-chain — consider sponsoring `withdraw()`

> Note: `createDuel` is submitted by the operator wallet, not the Waypoint user — Gas Sponsoring only covers Waypoint user transactions, not direct contract calls from the backend.

## 8. Fiat On-Ramp

Allow users to buy RON/USDC with credit card directly inside CryptoDuels.

Package: `@sky-mavis/waypoint` (separate from `tanto-widget`)

```bash
yarn add @sky-mavis/waypoint
```

```ts
import { Deposit } from '@sky-mavis/waypoint/deposit';

const deposit = new Deposit({ clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID! });
deposit.start();  // opens modal — Transak, Ramp, MoonPay, Onmeta
```

Supported providers: Transak, Ramp Network, MoonPay, Onmeta.

**When to show:** After Waypoint connects but before the user has enough USDC to enter a duel tier. Check `vaultBalance < selectedTierAmount` and surface a "Buy USDC" button.

See `references/waypoint-examples.md` → `waypoint-deposit.tsx` for full React component.

## 9. JWT Validation (Backend)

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

Full implementation in `references/waypoint-examples.md` → `waypoint-jwt-validator.ts`.

### Key Rotation Handling

- Libraries (`jwks-rsa`, `go-oidc`, `PyJWKClient`) cache JWKS internally and re-fetch on `kid` mismatch
- Set cache TTL < 7 days to ensure rotation is picked up before old key expires
- Monitor for `JsonWebTokenError: invalid signature` — indicates missed rotation

## 10. Authentication Flow

Waypoint auth is OAuth/OIDC — **not SIWE (EIP-4361)**. These are two separate auth systems in CryptoDuels:

| Auth Type | Protocol | Token | Backend Endpoint |
|-----------|----------|-------|-----------------|
| Waypoint | OAuth/OIDC | JWT ID token | `POST /auth/waypoint` |
| Ronin Wallet | SIWE (EIP-4361) | Signed message | `POST /auth/siwe` |

Both result in the same backend session with a Ronin address. Use Waypoint address from JWT `sub` field.

Flow:
1. User clicks "Connect" in tanto-widget → chooses Waypoint
2. Popup opens at `waypoint.roninchain.com` → social login
3. Waypoint redirects back with `id_token` (JWT)
4. Frontend sends `id_token` to `POST /api/auth/waypoint`
5. Backend validates JWT (JWKS), extracts address from `sub`
6. Backend creates session, returns access token
7. Frontend uses access token for WS auth and API calls

Full flow in `references/waypoint-examples.md` → `waypoint-auth-flow.ts`.

## 11. Gotchas

| Gotcha | Impact | Mitigation |
|--------|--------|-----------|
| Trial Mode limit is silent | 201st user sees generic error | Monitor Console; show "beta capacity" message |
| Waypoint address ≠ Ronin Wallet address | Same Sky Mavis account has 2 different addresses | Store address from JWT/connector, never derive cross-type |
| Redirect URI must match exactly | Auth fails silently with CORS-like error | Register both prod and localhost URIs in Console |
| JWKS cache invalidation | Old key expires after 7 days post-rotation | Set cache TTL ≤ 3 days; log `kid` mismatches |
| Gas Sponsoring only covers Waypoint txs | `createDuel` (operator-submitted) is NOT covered | Operator pays its own gas; only user-signed txs are sponsored |
| `ronin:` prefix required for deposit address | Ramp provider address input fails without it | Prepend `ronin:` to `address` before passing to `Deposit.start()` |
| `clientId` required for `createAccountOnConnect` | Referral tracking breaks | Always pass `clientId` to `TantoProvider` config |
| Token expiry default is 1 hour | Long duel sessions may expire mid-game | Implement silent re-auth before expiry; use refresh tokens |

## 12. Anti-Patterns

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

## 13. Reference Map

| File | Contents |
|------|----------|
| `references/waypoint-examples.md` | Full code: config, JWT validator, deposit component, auth flow |
| `../frontend-web3/SKILL.md` | Wagmi v2 hooks, USDC approval, vault interactions |
| `../siwe-authentication/SKILL.md` | SIWE flow for Ronin Wallet users |
| `../deploy-ronin/SKILL.md` | Contract addresses, Saigon testnet, Sourcify |

**Official docs:**
- Setup: https://docs.skymavis.com/mavis/ronin-waypoint/guides/get-started
- JWT validation: https://docs.skymavis.com/mavis/ronin-waypoint/guides/validate-token
- Gas sponsoring: https://docs.skymavis.com/mavis/ronin-waypoint/guides/sponsor-gas
- Deposit SDK: https://docs.skymavis.com/mavis/ronin-waypoint/reference/web-utilities-sdk
- tanto-widget: https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget
