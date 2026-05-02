---
name: frontend-web3
description: Frontend Web3 integration for CryptoDuels — wallet connection (Tanto Widget, Wagmi v2, Waypoint, RNS), USDC deposit/withdraw flows (exact approval, 2-step), on-chain reads/events (useReadContract, useWatchContractEvent), WebSocket client + SIWE authentication, game plugin system (CoinFlip, Dice, HigherLower animations), transaction UX patterns (pending/confirming/confirmed states), Framer Motion game animations, gas estimation (EIP-1559 Ronin), and Ronin-specific frontend gotchas.
trigger: "cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend"
scope: frontend
auto_invoke:
  - "conectar wallet con Tanto/Wagmi"
  - "implementar deposit/withdraw USDC"
  - "crear plugin de juego frontend"
  - "manejar transacciones UX"
  - "integrar WebSocket client + SIWE"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "apps/web/**"
    - "**/providers.tsx"
    - "**/wagmi*"
    - "**/wallet*"
    - "**/deposit*"
    - "**/withdraw*"
    - "**/games/**"
    - "**/useDeposit*"
    - "**/useWithdraw*"
    - "**/usePlayerBalance*"
    - "**/useDuel*"
    - "**/useWebSocket*"
  bashPattern:
    - "tanto"
    - "wagmi"
    - "siwe"
    - "@sky-mavis"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/tanto-widget-setup.md` — load only when setting up or troubleshooting the Tanto Widget / wallet provider configuration
> - `references/wagmi-contract-patterns.md` — load only when implementing on-chain reads, writes, or event watchers with Wagmi
> - `references/game-plugin-system.md` — load only when implementing game plugins, `interpretResult` logic, or the WS client hook
> - `references/duplicate-tab-prevention.md` — load only when implementing duplicate tab detection or the `useSessionGuard` hook
> - `references/wagmi-viem-versions-2026.md` — load only when planning a `wagmi`/`viem`/`tanto-widget` bump or evaluating breaking changes
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Frontend Web3 — CryptoDuels

Wallet connection, USDC flows, on-chain reads, WS client, game plugins, and transaction UX for Ronin.

> **Verificado: 2026-05-02** — refresh mensual del grupo `web3`.
> **Wagmi v3 (latest 3.6.9, May 2026)**: Breaking changes from v2. tanto-widget is still on Wagmi v2 — do NOT upgrade wagmi ahead of tanto-widget support. Pin `wagmi: ~2.x` in `package.json`. See §14 for migration map.
> **Viem 2.48.8 (latest, May 2026)**: Bug fixes around `prepareTransactionRequest` (preserves `nonce: 0`, was being dropped). Security: basic-auth credentials stripped from URLs in error messages (`viem 2.48.6+`). Project pinned at `viem 2.47.5` — bump to `~2.48.8` is low risk and recommended (only patch fixes + Tempo zones). See §14.
> **tanto-widget 0.0.6 (Feb 2026)**: latest release. Saigon `chainId` fix. `0.0.5` made `waypoint` config optional. Project should track `~0.0.6`.
> **Ronin L2 migration (OP Stack)**: Saigon testnet migrated Feb 2026. Mainnet hardfork **12 mayo 2026** (proximo). Chain ID 2020 unchanged. See §18.
> **Smart wallet onboarding (DappRadar Q1 2026)**: smart wallets +28% MAU vs +4% wallets tradicionales. Justifica priorizar Waypoint (keyless) sobre extensiones para nuevos usuarios.

**Complementary skills (do NOT duplicate):**
- `shadcn-ui` → UI components, theming
- `next-best-practices` → RSC, async APIs, App Router
- `money-decimal-handling` → BigInt, parseUnits, formatUnits, fee math
- `ws-protocol` → WS server-side, SIWE server verification
- `tailwind-v4-shadcn` → CSS framework

---

## 1. Provider Architecture

```
layout.tsx (Server Component)
└── Providers ('use client')
    └── WagmiProvider (config)
        └── QueryClientProvider
            └── TantoProvider (clientId, initialChainId)
                └── {children}
```

- `getDefaultConfig()` from `@sky-mavis/tanto-widget` — creates Wagmi config with Ronin chains
- Chains: `ronin` (2020) + `saigon` (202601) from `viem/chains`
- `keylessWalletConfig` enables Waypoint (social login)
- `walletConnectConfig` enables WalletConnect v2
- `multiInjectedProviderDiscovery` — EIP-6963 support (default `true`). Discovers all injected wallets without `window.ethereum` conflicts
- `createAccountOnConnect` — new TantoProvider option. Auto-creates Ronin Account on connect (for Ronin Referral Program). Requires `clientId`
- SSR hydration: `cookieToInitialState(wagmiConfig, headers().get("cookie"))`
- Next.js webpack fix required: `fs: false, net: false, tls: false` + externals

**Deep dive:** [references/tanto-widget-setup.md](references/tanto-widget-setup.md)

---

## 2. Wallet Connection

### Drop-in Button
```tsx
import { TantoConnectButton } from "@sky-mavis/tanto-widget";
// Handles all wallet types: Ronin Wallet, Waypoint, WalletConnect
<TantoConnectButton label="Connect Wallet" />
```

### Custom Button (Render Prop Pattern)
```tsx
"use client";
import { TantoConnectButton, useRnsName } from "@sky-mavis/tanto-widget";
import { useDisconnect } from "wagmi";

export function WalletButton() {
  const { disconnect } = useDisconnect();

  return (
    <TantoConnectButton
      label="Connect Wallet"
      render={({ isConnected, showModal, address, rns }) => {
        if (!isConnected) return <button onClick={showModal}>Connect Wallet</button>;
        return (
          <button onClick={() => disconnect()}>
            {rns ?? `${address?.slice(0, 6)}...${address?.slice(-4)}`}
          </button>
        );
      }}
    />
  );
}
```

### Chain Switching
```tsx
import { useSwitchChain } from "wagmi";
const { switchChain } = useSwitchChain();
// If user is on wrong chain:
switchChain({ chainId: 2020 }); // Ronin mainnet
```

---

## 3. USDC Deposit Flow (2-Step: Approve + Deposit)

```typescript
import { useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { parseUnits } from "viem";
import { erc20Abi } from "viem";

type DepositStep = "idle" | "approving" | "depositing" | "confirming" | "done" | "error";

export function useDeposit() {
  const [step, setStep] = useState<DepositStep>("idle");
  const { writeContractAsync } = useWriteContract();

  async function deposit(amount: string) {
    const parsedAmount = parseUnits(amount, 6);
    setStep("approving");
    try {
      // Step 1: Exact approval — NEVER MaxUint256
      const approveTx = await writeContractAsync({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: "approve",
        args: [VAULT_ADDRESS, parsedAmount],
      });
      await waitForTransactionReceipt(wagmiConfig, { hash: approveTx });

      // Step 2: Deposit
      setStep("depositing");
      const depositTx = await writeContractAsync({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "deposit",
        args: [parsedAmount],
      });

      setStep("confirming");
      await waitForTransactionReceipt(wagmiConfig, { hash: depositTx });
      setStep("done");
    } catch (err) {
      setStep("error");
    }
  }

  return { deposit, step };
}
```

**Rules:**
- ALWAYS exact approval: `parseUnits(amount, 6)`, NEVER `MaxUint256`
- Show 2 steps in UI: "Approving USDC..." → "Depositing..."
- Verify balance on-chain after: `useReadContract({ functionName: "balances" })`
- See `money-decimal-handling` skill for BigInt math

---

## 4. Withdraw Flow (1-Step)

```typescript
export function useWithdraw() {
  const { writeContractAsync } = useWriteContract();

  async function withdraw(amount: string) {
    const hash = await writeContractAsync({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: "withdraw",
      args: [parseUnits(amount, 6)],
    });
    await waitForTransactionReceipt(wagmiConfig, { hash });
  }

  return { withdraw };
}
```

- `withdraw()` NEVER pauses (contract invariant)
- Confirm with `waitForTransactionReceipt`

---

## 5. On-Chain Reads

```typescript
import { useReadContract } from "wagmi";
import { formatUnits } from "viem";

// Player balance
const { data: balance } = useReadContract({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: "balances",
  args: [userAddress],
  query: { enabled: !!userAddress, refetchInterval: 10_000 },
});
// balance is bigint — formatUnits(balance, 6) for display only

// Tier config
const { data: tier } = useReadContract({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: "tiers",
  args: [tierId],
});

// In-duel check
const { data: inDuel } = useReadContract({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: "inDuel",
  args: [userAddress],
});
```

- All return `bigint` — use `formatUnits(balance, 6)` only for display
- Configure `refetchInterval` on balance for auto-refresh

**Deep dive:** [references/wagmi-contract-patterns.md](references/wagmi-contract-patterns.md)

---

## 5b. Pre-validate Writes con `useSimulateContract`

```typescript
import { useSimulateContract, useWriteContract } from "wagmi";

const { data: sim, error: simError } = useSimulateContract({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: "withdraw",
  args: [parseUnits(amount, 6)],
  query: { enabled: parsed > 0n && parsed <= balance },
});
const { writeContract, isPending } = useWriteContract();

return (
  <button
    disabled={!sim?.request || isPending}
    onClick={() => writeContract(sim!.request)}
  >
    {simError ? "Cannot withdraw" : "Withdraw"}
  </button>
);
```

**Por que importa para CryptoDuels:**
- Detecta reverts ANTES de mostrar el modal de la wallet (`InsufficientBalance`, `PlayerInDuel`, `TierNotActive`).
- Recomendado por Wagmi v2 para todo `useWriteContract` con argumentos no triviales.
- Combinable con `simError` mapping a mensajes (§Error Handling Patterns en `references/wagmi-contract-patterns.md`).
- Para `deposit` 2-step: simular SOLO el `deposit` post-`approve` no aporta (allowance recien creada). Simular `withdraw`, `cancelDuel`, y futuros `commitDuel`.

---

## 6. Event Watching (On-Chain Verification)

```typescript
import { useWatchContractEvent } from "wagmi";

useWatchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: "DuelResolved",
  enabled: !!activeDuelId,
  onLogs: (logs) => {
    const match = logs.find((l) => l.args.duelId === activeDuelId);
    if (match) {
      const { winner, prize, seed } = match.args;
      // Cross-validate against WS result
    }
  },
});
```

**Critical rule:** Verify duel result against on-chain `DuelResolved` event, NOT only the WS message.

---

## 7. WebSocket Client + SIWE (Client-Side)

Full `useWebSocket` hook with SIWE authentication in [references/game-plugin-system.md](references/game-plugin-system.md).

Key rules:
- Use `useSignMessage` from Wagmi to sign SIWE message received from server
- Reconnection with exponential backoff + jitter (see `ws-protocol` skill §Reconnect)
- Do NOT maintain on-chain event subscriptions from frontend — all via backend worker

---

## 8. Game Plugin System

Full interface definitions, plugin registry, and all `interpretResult` implementations (CoinFlip, Dice, HigherLower) in [references/game-plugin-system.md](references/game-plugin-system.md). Load when implementing game plugins.

Key rules:
- `GamePlugin.id` MUST match contract `gameType` (0=CoinFlip, 1=Dice, 2=HigherLower)
- `interpretResult` is for display only — the contract determines the actual winner
- Dice tiebreak: `(seed >> 16n) % 2n` — deterministic, not random

---

## 9. Transaction UX Patterns

| State | UI | Duration |
|-------|-----|----------|
| Pending signature | "Confirm in wallet..." + wallet icon | User action |
| Broadcasting | "Sending transaction..." + spinner | ~1s |
| Confirming | "Waiting for confirmation..." + block animation | ~3-6s (Ronin) |
| Confirmed | Success toast/checkmark | Instant |
| Failed | Error message + retry button | Instant |

**Ronin timing:** ~3s blocks, ~6s finality, ~8-9s total duel (VRF callback).

**cancelDuel UX:** Show countdown timer from `duel.createdBlock + 100 blocks` (~5 min). Either player can cancel after timeout.

### Transaction Receipt Pattern
```typescript
const { data: hash, writeContract } = useWriteContract();
const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

// writeContract.isPending → "Confirm in wallet..."
// hash && isConfirming → "Waiting for confirmation..."
// isSuccess → "Transaction confirmed!"
```

---

## 10. Gas Estimation (EIP-1559 on Ronin)

```typescript
import { useEstimateFeesPerGas } from "wagmi";

const { data: fees } = useEstimateFeesPerGas({ chainId: 2020 });
// fees?.maxFeePerGas — total fee per gas
// fees?.maxPriorityFeePerGas — priority tip
```

- NEVER hardcode 20 gwei — Ronin gas floor is 20 gwei + dynamic basefee
- Wagmi handles gas estimation automatically in `useWriteContract`
- Only show gas estimate in UI if user requests it

---

## 11. Ronin-Specific Frontend Gotchas

1. **Waypoint Trial Mode**: Max 200 users, 50 RON total. Upgrade flow (verificado 2026-05): contactar al PoC de Sky Mavis para allowlist + aprobacion de la app. NO existe boton de "upgrade" en el Developer Console. Solicitar upgrade ANTES de marketing externo (riesgo: si llega a 200 usuarios, los siguientes onboardings fallan silenciosamente). Smart wallet onboarding +28% MAU vs +4% wallet tradicional (DappRadar Q1 2026) — justifica priorizar Waypoint.
2. **Trusted Domain**: Register in Ronin Ecosystem Projects GitHub repo — without this, users see "Unverified" warning
3. **RNS**: `useRnsName()` built into Tanto Widget, no extra library needed
4. **Fiat on-ramp**: `@sky-mavis/waypoint/deposit` — Transak/Moonpay/Ramp. Address prefix `ronin:` for Ramp
5. **Gas sponsoring**: Contact Ronin for $20k grant — config only, no frontend code
6. **CSP headers**: WalletConnect + Waypoint need CSP exceptions in Next.js config
7. **Next.js webpack fix**: `fs: false, net: false, tls: false` + externals for WalletConnect
8. **L2 migration (OP Stack)**: Saigon testnet migrated Feb 2026. Mainnet Q1-Q2 2026 — chain ID stays 2020. Adds L1 data fee. RON remains gas token. 12x faster blocks. See §18
9. **RPC limits**: 100 req/s public, dedicated provider for production. Use `batch.multicall` to reduce calls
10. **BigInt to JSON**: `JSON.stringify` throws on BigInt — always convert to string first
11. **EIP-6963**: Tanto Widget enables `multiInjectedProviderDiscovery` by default — no `window.ethereum` conflicts with other wallets
12. **`createAccountOnConnect`**: New TantoProvider flag — auto-creates Ronin Account on connect (Referral Program). Requires `clientId`

---

## 12. Anti-Patterns

| Anti-Pattern | Correct |
|-------------|---------|
| `approve(MaxUint256)` (unlimited) | `approve(exactAmount)` — exact per deposit |
| Trust WS data for result | Verify against `DuelResolved` on-chain event |
| `number` for USDC amounts | `BigInt` always, `formatUnits` only for display |
| Event subscriptions from frontend | All via backend worker (RPC limit 100 subs/day) |
| Hardcode gas 20 gwei | `useEstimateFeesPerGas` or let Wagmi auto-estimate |
| `useEffect` to init WS | Custom hook `useWebSocket` with cleanup + reconnect |
| Render balance unformatted | `formatUnits(balance, 6)` + show max 2 decimals |
| `JSON.stringify(bigintValue)` | Convert to string first: `balance.toString()` |
| Upgrade wagmi to v3 | Pin to wagmi v2.x — tanto-widget requires v2. v3 renames hooks and changes connectors API. |
| Import from `viem/experimental` (EIP-7702) | EIP-7702 stabilized — import from `viem` or `viem/utils` directly |
| Skip `batch.multicall` on publicClient | Enable it — reduces Ronin RPC calls significantly (100 req/s limit) |
| Ignore EIP-6963 | tanto-widget `multiInjectedProviderDiscovery: true` (default) handles it — no `window.ethereum` conflicts |

---

## 13. EIP-712 vs SIWE (personal_sign)

Ronin Gold Standard recommends EIP-712 for signed messages. CryptoDuels uses SIWE (Sign-In with Ethereum) which relies on `personal_sign` (EIP-191). This section documents the tradeoff.

### What each standard does

- **EIP-712** — Typed structured data signing. The wallet popup shows human-readable fields (domain, action, parameters) in a structured layout. The user sees exactly what they are signing.
- **SIWE / EIP-191** (`personal_sign`) — Signs a raw text message. The wallet shows the plaintext string (e.g., "Sign in with Ethereum to cryptoduels.gg..."). Standardized by EIP-4361 for authentication.

### Tradeoff comparison

| Dimension | EIP-712 (typed data) | SIWE / personal_sign |
|-----------|---------------------|----------------------|
| **UX** | Better — structured fields in wallet popup | Adequate — readable plaintext, but no field separation |
| **Security for auth** | Equivalent — both prove address ownership | Equivalent — SIWE includes nonce, domain, expiry |
| **Implementation complexity** | Higher — define typed data schema, domain separator, custom verification | Lower — `siwe` library handles create/verify, tanto-widget supports out-of-box |
| **Ronin Gold Standard** | Recommended | Not explicitly required, but not the recommendation |
| **Library support** | Manual: `signTypedData` from Wagmi + custom server verification | Turnkey: `siwe` npm package + `useSignMessage` from Wagmi |
| **Replay protection** | Must implement manually (nonce, chainId in struct) | Built-in (nonce, domain, chain-id, expiration in SIWE message) |

### Decision for CryptoDuels

**Start with SIWE** (EIP-191 / `personal_sign`):
- Simpler implementation — `siwe` library + `useSignMessage` covers the full auth flow
- Well-supported by `@sky-mavis/tanto-widget` and Wagmi v2
- Built-in replay protection (nonce, domain binding, expiration)
- Sufficient for authentication (the only use case for signed messages in CryptoDuels)

**Migrate to EIP-712 if** Ronin explicitly requires it for Gold Standard compliance or if we add use cases beyond auth (e.g., gasless meta-transactions, off-chain order signing) where structured data display matters.

### Anti-pattern

| Do NOT | Why |
|--------|-----|
| Implement EIP-712 from scratch just for login | SIWE covers auth needs with less code and better library support |
| Use `personal_sign` for non-auth signatures (e.g., meta-tx) | EIP-712 is the correct choice for structured actions — users must see what they sign |
| Skip nonce/domain in any signing scheme | Replay attacks — both SIWE and EIP-712 need these, but SIWE includes them by default |

---

## 14. Wagmi v3 & Viem v2 Updates (2026)

> **Verificado 2026-05-02:** wagmi 3.6.9, viem 2.48.8, tanto-widget 0.0.6.

**TL;DR (refresh mayo 2026):**
- `wagmi`: pin `~2.x`. NO bumpear a v3 — tanto-widget aun en v2.
- `viem`: bumpear `2.47.5 → ~2.48.8` (patches: `nonce: 0` fix, stripping de creds en URL errors).
- `tanto-widget`: bumpear a `~0.0.6` (Saigon chainId fix).
- Habilitar `batch: { multicall: { wait: 16 } }` en `createPublicClient` para reducir RPC calls (limite Ronin 100 req/s).

```typescript
const client = createPublicClient({
  chain: ronin,
  transport: http(),
  batch: { multicall: { wait: 16 } },
});
```

**Deep dive (changelog completo + plan de migracion):** [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md)

## 15. Duplicate Tab Prevention (BroadcastChannel)

Player opens 2 tabs → both connect WS → joins same queue twice. Two layers of defense:

- **Server-side (exists):** Close code `4002 ALREADY_CONNECTED` — authoritative but has a race condition window between tab open and WS connect.
- **Client-side (complement):** `useSessionGuard()` hook using `BroadcastChannel("cryptoduels_session")`. Detects duplicates **before** WS connects.

Pattern: on mount, broadcast `TAB_OPENED`. A sender does NOT receive its own message — only other tabs do. On receiving `TAB_OPENED`, show blocking modal ("Ya tienes CryptoDuels abierto en otra pestaña") and skip WS connection. Same-origin only. Baseline since March 2022 (all modern browsers).

**Anti-pattern:** Relying only on server-side `4002` detection — race condition window causes poor UX (flash of normal UI → abrupt disconnect).

**Deep dive:** [references/duplicate-tab-prevention.md](references/duplicate-tab-prevention.md) — full `useSessionGuard()` hook, `SessionGuardGate` component, browser support table.

---

## 16. Clipboard for Addresses

Every wallet address, duel ID, and tx hash display MUST have a copy button.

### Pattern

```tsx
async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copiado");
  } catch {
    toast.error("No se pudo copiar");
  }
}

// Usage in component
<button onClick={() => copyToClipboard(address)} aria-label="Copiar direccion">
  <CopySimple size={16} weight="light" />
</button>
```

### Rules

- `navigator.clipboard.writeText()` is async — requires HTTPS + user gesture (click/tap)
- No fallback needed — all modern browsers (and Ronin Wallet WebView) support it
- Always wrap in try/catch — permission can be denied in embedded contexts
- Show toast feedback: "Copiado" on success, error on failure
- Apply to: truncated addresses (`0x1234...abcd`), duel IDs, tx hashes in history/receipts

---

## 18. Ronin L2 Migration (OP Stack) — Frontend Impact

Ronin is migrating from L1 sidechain to Ethereum L2 (OP Stack). Saigon testnet migrated Feb 5, 2026 (block 45,528,550). Mainnet target: Q1-Q2 2026.

### What changes for CryptoDuels frontend

| Aspect | Before (L1) | After (L2) | Action needed |
|--------|-------------|------------|---------------|
| Chain ID (mainnet) | 2020 | **2020** (unchanged) | None |
| Chain ID (Saigon) | 2021 | **202601** | Already configured |
| Gas token | RON | **RON** (custom gas token) | None |
| Block time | ~3s | ~0.25s (12x faster) | Reduce `refetchInterval` on balance reads |
| Finality | ~6s | Faster (L2 sequencer) | Shorter confirmation UI |
| Gas pricing | EIP-1559 | EIP-1559 + L1 data fee | Wagmi auto-estimates — no code change |
| `eth_getLogs` | Full range | **Cannot span L1/L2 boundary** on Saigon | Use block range checks for historical queries |
| Block explorer | app.roninchain.com | New L2 explorer (TBD mainnet) | Update explorer links when ready |

### Frontend preparation checklist

1. No immediate code changes required — chain ID, gas token, wallet connection all stay the same
2. Post-migration: reduce `refetchInterval` on balance reads (10s → 3-5s) since blocks are 12x faster
3. Post-migration: shorten confirmation UX timing estimates in §9 (currently "3-6s")
4. Watch for: new L1 data fee component in gas estimates (Wagmi handles automatically)
5. `useBlobBaseFee` hook (wagmi v3) becomes relevant post-migration for L2 fee visibility

### Anti-pattern

| Do NOT | Why |
|--------|-----|
| Change chain ID in config preemptively | Mainnet stays 2020. Saigon already 202601 |
| Query historical logs across L1/L2 boundary in single call | Will fail on Saigon — split into two range queries |
| Hardcode gas estimates based on L1 timing | L2 blocks are 12x faster — let Wagmi auto-estimate |

---

## 19. Programmatic Modal Control (useTantoModal)

```tsx
import { useTantoModal } from "@sky-mavis/tanto-widget";

function ConnectPrompt() {
  const { open, show, hide } = useTantoModal();

  return (
    <button onClick={show}>
      Connect your Ronin Wallet
    </button>
  );
}
```

- `show()` — opens the wallet connection modal programmatically
- `hide()` — closes it
- `open` — boolean, current state
- Use when you need to trigger wallet connect from custom UI elements (e.g., deposit page CTA, game lobby prompt)

---

## 20. Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/tanto-widget-setup.md](references/tanto-widget-setup.md) | Provider tree, config, SSR, theming, webpack fix | Setting up wallet |
| [references/wagmi-contract-patterns.md](references/wagmi-contract-patterns.md) | Full hooks with types and error handling | Writing contract calls |
| [references/duplicate-tab-prevention.md](references/duplicate-tab-prevention.md) | `useSessionGuard()` hook, `SessionGuardGate`, BroadcastChannel | Duplicate tab detection |
| [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md) | Versions table, v2→v3 hooks rename, viem changelog, plan de migracion | Planning a wagmi/viem/tanto bump |
| [references/game-plugin-system.md](references/game-plugin-system.md) | GamePlugin interface, registry, interpretResult, WS client + SIWE | Game plugins, WS client |
| `money-decimal-handling` skill | BigInt, parseUnits, formatUnits, fee math | Any USDC calculation |
| `ws-protocol` skill | WS server-side, SIWE server verification, reconnect | Integrating WS |
| `docs/SPEC.md` §7 | Frontend spec, pages, routing | General reference |
| `docs/RONIN.md` | Ecosystem, addresses, SDKs | Ronin-specific config |
| `docs/GAMES.md` | Game logic, seed-to-result | Game plugins |
