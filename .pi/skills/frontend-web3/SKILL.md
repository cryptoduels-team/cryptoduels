---
name: frontend-web3
description: Frontend Web3 integration for CryptoDuels — wallet connection (Tanto Widget, Wagmi v2, Waypoint, RNS), USDC deposit/withdraw flows (exact approval, 2-step), on-chain reads/events (useReadContract, useWatchContractEvent), WebSocket client + SIWE authentication, game plugin system (CoinFlip, Dice, HigherLower animations), transaction UX patterns (pending/confirming/confirmed states), Framer Motion game animations, gas estimation (EIP-1559 Ronin), and Ronin-specific frontend gotchas.
trigger: "cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend"
scope: web3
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
> - `references/wagmi-viem-versions-2026.md` — load only when planning a `wagmi`/`viem`/`tanto-widget` bump, eth_getLogs split points, or evaluating breaking changes
> - `references/eip712-vs-siwe.md` — load only when evaluating EIP-712 vs SIWE for auth or meta-transactions
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Frontend Web3 — CryptoDuels

Wallet connection, USDC flows, on-chain reads, WS client, game plugins, and transaction UX for Ronin.

> **Verificado: 2026-11-10** — version claims refresh (viem 2.57.17, TanStack Query 5.107.1, Privy JWT spec).
> **Wagmi latest = 3.7.7 (2026-08-27)**, dist-tag `latest` ahora apunta a v3. tanto-widget sigue en Wagmi v2 — do NOT upgrade wagmi ahead of tanto-widget support. Pin `wagmi: ^2` in `package.json` (latest v2 = 2.19.5, peer `viem: 2.x` — pin decision unchanged). 3.7.7 = patch only: fixes Tempo Zone action compatibility with viem 2.56.0 + Metro connector crash; bumps @wagmi/core 3.6.5, @wagmi/connectors 8.2.0 (min `accounts` peer 0.18). [fuente: wagmi 3.7.7 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.7), [fuente: wagmi 2.19.5 on npm](https://registry.npmjs.org/wagmi/2.19.5). See §14 and §17 for full migration map.
> **Viem ^2.56.7 (apps/web, 2026-09)**: apps/web pinned `^2.56.7`. 2.56.0 breaking changes scoped entirely to `viem/tempo` — no impact on CryptoDuels. **2.57.x breaking changes:** (1) modular entrypoints REMOVED — import from `viem` directly; (2) `logIndex`/`transactionIndex` on `Log` changed from `bigint` to `number`; (3) `prepareRequest` → `prepareTransactionRequest` moved to `viem/actions`. Patches: 2.57.4 fix `waitForTransactionReceipt` reverted txs (#5190); 2.57.11 default cacheTime for block number = `min(pollingInterval, chain.blockTime / 2)`; 2.57.12 `waitForTransactionReceipt` gains `replacement` param para detectar tx reemplazada antes del primer poll; `watchEvent` pasa `strict: true` al fallback `getLogs`; 2.57.17 `parseEventLogs` filter fix — ya no drop matches cuando integer event filters son JS numbers vs decoded bigints. npm latest = 2.57.17. See §14 for full migration details. [fuente: package.json], [fuente: viem migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)
> **TanStack Query 5.107.1 (npm latest)**: `queryClient.fetchQuery`, `prefetchQuery`, `ensureQueryData` DEPRECATED → use `queryClient.query()` / `queryClient.infiniteQuery()`. New exports: `FocusManager`, `OnlineManager`, `TimeoutManager` types. apps/web pin: `^5.103.1`. query-devtools 5.107.0 añade filter scope toggle (query key / data / both). [fuente: TanStack Query CHANGELOG](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)
> **Viem v3 en el horizonte**: dist-tag `next` de npm apunta a `3.0.0-next.13` — major v3 aún no estable. [fuente: viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags). Cuando v3 se estabilice, re-evaluar el peer `viem: 2.x` de wagmi v2 y la compatibilidad de tanto-widget. Ver §14.
> **TanStack Query deprecations**: Si se usa `queryClient.fetchQuery`/`prefetchQuery`/`ensureQueryData` directamente (no por Wagmi), migrar a `queryClient.query()` / `queryClient.infiniteQuery()`. Ver §14.
> **Tempo Amount objects (wagmi core #5188)**: token balance/allowance reads return `Amount` objects, not bare bigint/decimal. Relevant si se integra Tempo DeFi composability.
> **@wagmi/connectors 8.2.0** (Aug 2026): peer dependency packages for wagmi v3 connectors. Each connector now a separate package. See §17 for connector table.
> **tanto-widget 0.0.6** (GitHub releases, not on NPM yet — npm `latest` sigue 0.0.5, re-verificado 2026-09-01): `waypoint` config opcional, Saigon chainId `202601` corregido. Project tracks `^0.0.5`. [fuente: tanto-widget dist-tags en npm](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags), [fuente: tanto-kit releases en GitHub](https://github.com/skymavis/tanto-kit/releases).
> **Ronin L2 completado**: Mainnet hardfork **completado 12-may-2026 (block 55,577,490)**. Skynet RPC **SUNSET** — migrar a Alchemy/Chainstack/dRPC. See §11 gotcha #13, §18.
> **Smart wallet onboarding (DappRadar Q1 2026)**: smart wallets +28% MAU vs +4% wallets tradicionales. Justifica priorizar Waypoint (keyless) sobre extensiones para nuevos usuarios.
> **Privy JWT spec**: Global Wallets usan ES256 + SPKI para validación de tokens JWT. [fuente: Privy docs](https://docs.privy.io/wallets/global-wallets/overview)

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
            └── TantoProvider (config: {clientId, initialChainId, createAccountOnConnect, hideConnectSuccessPrompt}, theme: oklch custom)
                └── {children}
```

- `getDefaultConfig()` from `@sky-mavis/tanto-widget` — creates Wagmi config with Ronin chains
- Chains: `ronin` (2020) + `saigon` (202601) from `viem/chains`
- `keylessWalletConfig` enables Waypoint (social login)
- `walletConnectConfig` enables WalletConnect v2
- `multiInjectedProviderDiscovery` — EIP-6963 support (default `true` in `getDefaultConfig()`). Pass `{ multiInjectedProviderDiscovery: false }` to disable. **v3: renombrado a `providerDiscovery`** (#5128).
- `createAccountOnConnect` — new TantoProvider option. Auto-creates Ronin Account on connect (for Ronin Referral Program). Requires `clientId`
- SSR hydration: `cookieToInitialState(wagmiConfig, headers().get("cookie"))`
- Next.js webpack fix required: `fs: false, net: false, tls: false` + externals

**Deep dive:** [references/tanto-widget-setup.md](references/tanto-widget-setup.md)

---

## 2. Wallet Connection

### Drop-in Button
import { TantoConnectButton } from "@sky-mavis/tanto-widget";
// Supported wallets: Ronin Wallet, Ronin Waypoint/Stash, WalletConnect v2, Coinbase Wallet, Safe Wallet, injected EIP-6963
<TantoConnectButton label="Connect Wallet" />

### Chain Switching
import { useSwitchChain } from "wagmi";
const { switchChain } = useSwitchChain();
switchChain({ chainId: 2020 }); // Ronin mainnet

**Deep dive:** [references/tanto-widget-setup.md](references/tanto-widget-setup.md)

### Embedded Wallet UI (no modal)

Para integrar el connection UI directamente en la página (no como modal popup):

```tsx
import { TantoEmbeddedWidget } from "@sky-mavis/tanto-widget";
// Renders inline wallet connection — useful for dedicated /connect pages
<TantoEmbeddedWidget />
```

### Custom Connect Button (render prop)

Para control total sobre el botón de conexión:

```tsx
import { TantoConnectButton } from "@sky-mavis/tanto-widget";

<TantoConnectButton>
  {({ isConnected, showModal, address, rns, chainId }) =>
    isConnected ? (
      <p>{rns || address} (chain {chainId})</p>
    ) : (
      <button onClick={showModal}>Connect Wallet</button>
    )
  }
</TantoConnectButton>
```

[fuente: tanto-kit README](https://github.com/skymavis/tanto-kit/blob/main/packages/widget/README.md)

### Programmatic Modal Control

Usa el hook `useTantoModal()` para abrir/cerrar el modal programáticamente:

```tsx
import { useTantoModal } from "@sky-mavis/tanto-widget";
const { open, show, hide } = useTantoModal();
```

`open` es boolean (¿modal abierto?), `show()` y `hide()` son funciones.

---

## 3. USDC Deposit Flow (2-Step: Approve + Deposit)



- ALWAYS exact approval: parseUnits(amount, 6), NEVER MaxUint256.
- Show 2 steps in UI: Approving USDC -> Depositing.
- Verificar balance on-chain despues: useReadContract(balances).
- Ver money-decimal-handling para BigInt math.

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
const { data: balance } = useReadContract({
  address: VAULT_ADDRESS, abi: vaultAbi,
  functionName: "balances", args: [userAddress],
  query: { enabled: !!userAddress, refetchInterval: 5_000 },
});
```

- balance es bigint - formatUnits(balance, 6) solo para display. Post-L2: refetchInterval a 3-5s.
- Para multiples lecturas simultaneas -> usar useReadContracts (section 5b).

**Deep dive:** [references/wagmi-contract-patterns.md](references/wagmi-contract-patterns.md)

---

## 5b. Batch Reads con `useReadContracts`

Para múltiples lecturas simultáneas — una sola RPC call vía multicall3:

```typescript
import { useReadContracts } from "wagmi";
const { data } = useReadContracts({
  contracts: [
    { address: VAULT_ADDRESS, abi: vaultAbi, functionName: "balances", args: [userAddress] },
    { address: VAULT_ADDRESS, abi: vaultAbi, functionName: "inDuel", args: [userAddress] },
  ],
  query: { enabled: !!userAddress },
});
const [balance, inDuel] = data ?? [];
// balance?.result → bigint | undefined; revisar .error por contrato (allowFailure: true por defecto)
```

- Crítico con límite 100 req/s de Ronin — siempre preferir batch sobre múltiples `useReadContract`.
- `batchSize: 0` elimina límite de bytes por chunk.

---

## 5c. Pre-validate Writes con useSimulateContract

```typescript
import { useSimulateContract, useWriteContract } from "wagmi";
const { data: sim, error: simError } = useSimulateContract({
  address: VAULT_ADDRESS, abi: vaultAbi,
  functionName: "withdraw",
  args: [parseUnits(amount, 6)],
  query: { enabled: parsed > 0n && parsed <= balance },
});
```

- Detecta reverts antes del modal (InsufficientBalance, PlayerInDuel, TierNotActive).
- No simular deposit 2-step (allowance recien creada). Si simular withdraw, cancelDuel.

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

> **viem 2.57.17 parseEventLogs filter fix:** Antes, cuando event filters en JavaScript eran números (no bigint) y los valores decodeados eran bigints, `parseEventLogs` dropaba los matches. Esto afectaba el patrón de verificación on-chain (§6). Con 2.57.17 (apps/web `^2.56.7` resuelve a este), la verificación `match.args.duelId === activeDuelId` ya no sufre de este problema. [fuente: viem 2.57.17 release — PR #5428](https://github.com/wevm/viem/releases)
>
> **viem 2.57.12 replacement detection:** `waitForTransactionReceipt` ahora acepta parámetro `replacement` para detectar cuando una tx fue reemplazada (dropped + rebroadcast con mayor gas) antes del primer poll. El `onReplaced` callback también dispara para confirmaciones > 1. Relevante para deposit/withdraw UX. [fuente: viem 2.57.12 release — PR #5284](https://github.com/wevm/viem/releases)
>
> **viem 2.57.12 watchEvent strict:** `watchEvent` ahora pasa `strict: true` al fallback `getLogs`, evitando que se emitan logs que no coinciden en RPCs sin soporte de filtros. [fuente: viem PR #5309](https://github.com/wevm/viem/releases)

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
| Pending | "Confirm..." | User action |
| Broadcasting | "Sending..." | ~1s |
| Confirming | "Waiting..." | ~2-3s (post-L2) |
| Confirmed | Success toast | Instant |
| Failed | Error + retry | Instant |

**Ronin timing:** ~0.25s blocks, ~8-9s total duel (VRF callback igual). cancelDuel: countdown timer de `duel.createdBlock + 100 blocks` (~5 min).

### Transaction Receipt Pattern
```typescript
const { data: hash, writeContract } = useWriteContract();
const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });
// writeContract.isPending -> "Confirm in wallet..."
// hash && isConfirming -> "Waiting for confirmation..."
// isSuccess -> "Transaction confirmed!"
```


## 10. Gas Estimation (EIP-1559 on Ronin — post-L2)

```typescript
import { useEstimateFeesPerGas } from "wagmi";

const { data: fees } = useEstimateFeesPerGas({ chainId: 2020 });
// fees?.maxFeePerGas — total (priority + basefee)
// fees?.maxPriorityFeePerGas — tip to sequencer
```

**Post-hardfork:** `priority_fee` floor = 20 gwei (se mantiene). `base_fee` dinámico (empieza 1 gwei). Total mínimo = 21+ gwei. No hardcodear total. Wagmi auto-estima en `useWriteContract` — sin cambios de código. **Nota:** viem 2.55.10+ fix base fee rounding (#4862) mejora precisión de gas estimation. viem 2.55.17+ Isthmus upgrade (#4290) mejora aún más con `getOperatorFee` del Gas Price Oracle para OP Stack L2s como Ronin. Transacciones post-upgrade pueden usar menos gas que antes.

---

## 11. Ronin Gotchas

1. **Waypoint Trial Mode:** Max 200 users, 50 RON. Contactar PoC Sky Mavis para allowlist. Smart wallet +28% MAU (DappRadar Q1 2026).
2. **Trusted Domain:** Register in Ronin Ecosystem Projects — unverified warning sin esto.
3. **RNS:** useRnsName() built-in tanto widget. useRnsAddress() para resolver nombre -> direccion.
4. **Fiat on-ramp (Privy `useDepositFunds`):** `useDepositFunds()` from `@privy-io/react-auth` — opens a funding modal supporting Stripe, MoonPay, and Meld. Call `depositFunds({ destination: { asset, chain: 'eip155:2020' }, fiat: {...} })`. Fiat sources: USD, EUR, GBP, AUD, BRL (50+ with KYB). Returns `{method: 'fiat', status: 'submitted'|'confirmed'}` or `{method: 'crypto', status: 'address_shown'|'completed'}`. Crypto deposits use CAIP-2 chain identifiers. Requires authenticated session. **`@privy-io/react-auth` is NOT a dependency of this project today** — must be added (`pnpm add @privy-io/react-auth`) before any of this code will build; this is forward-looking guidance for the Stash/Privy migration. Legacy `@sky-mavis/waypoint/deposit` (Transak/Moonpay/Ramp) — deprecated post-Stash migration.
5. **Gas sponsoring:** Contactar Ronin para $20k grant — solo config, sin frontend code.
6. **CSP headers:** WalletConnect + Waypoint necesitan CSP exceptions en Next.js config.
7. **Next.js webpack fix:** `fs: false, net: false, tls: false` + externals para WalletConnect.
8. **L2 completado 12-may-2026:** Hardfork completado, block 55,577,490. Chain ID 2020 sin cambios. Bloques 12x mas rapidos (~0.25s).
9. **RPC limits:** 100 req/s public, provider dedicado para produccion. Usar `batch.multicall`.
10. **BigInt to JSON:** JSON.stringify throws on BigInt — convertir a string primero.
11. **EIP-6963:** tanto widget activa `multiInjectedProviderDiscovery` por defecto en `getDefaultConfig()` (pasa `{ multiInjectedProviderDiscovery: false }` para desactivar).
12. **createAccountOnConnect:** Nuevo flag TantoProvider — auto-crea Ronin Account (Referral Program).
13. **Skynet RPC SUNSET:** Migrar a Alchemy/Chainstack/dRPC. Alchemy (300M CU free), Chainstack (3M req free), dRPC ($49+/mo).
14. **Privy JWT spec:** Global Wallets JWT = ES256 + SPKI. [fuente: Privy docs](https://docs.privy.io/wallets/global-wallets/overview)

## 12. Anti-Patterns

| Anti-Pattern | Correct |
|-------------|---------|
| approve(MaxUint256) (unlimited) | approve(exactAmount) — exact per deposit |
| Trust WS data for result | Verify against DuelResolved on-chain event |
| number for USDC amounts | BigInt always, formatUnits solo display |
| Event subscriptions from frontend | Todo via backend worker (RPC limit 100 subs/day) |
| Hardcode TOTAL gas 20 gwei | useEstimateFeesPerGas. Priority floor=20gwei, base_fee dinamico |
| useEffect para init WS | Custom hook useWebSocket con cleanup + reconnect |
| Render balance unformatted | formatUnits(balance, 6) + max 2 decimals |
| Upgrade wagmi to v3 | Pin wagmi v2.x — tanto-widget requiere v2 |
| Ignorar batch.multicall | Habilitar en publicClient — reduce llamadas RPC (limite 100 req/s) |

---

## 13. EIP-712 vs SIWE (personal_sign)

**Decision CryptoDuels: usar SIWE** (`personal_sign` / EIP-191) para auth. Más simple, soportado por tanto-widget v2, replay-protection built-in (nonce, domain, expiry). Migrar a EIP-712 solo si Ronin Gold Standard lo exige o si se agregan meta-transacciones.

**Deep dive (tabla comparativa, tradeoffs, anti-patrones):** [references/eip712-vs-siwe.md](references/eip712-vs-siwe.md)

---

## 14. Wagmi v3 & Viem Updates (2026)

> **Verificado 2026-11-10:** wagmi: ^2 (v3 bloqueado), viem: ^2.56.7 (breaking 2.57.x — ver abajo, latest 2.57.17), tanto-widget ^0.0.5, TanStack Query ^5.103.1 (npm latest 5.107.1).

Habilitar multicall:
```typescript
const client = createPublicClient({ chain: ronin, transport: http(), batch: { multicall: { wait: 16 } } });
```

### Viem 2.57.x — Breaking Changes (CRITICAL)

1. **Entrypoints modulares REMOVED:** imports de viem/abi, viem/contract, viem/public → viem directamente. [fuente](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)
2. **logIndex/transactionIndex bigint → number:** revisar parseEventLogs outputs. [fuente](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)
3. **prepareRequest → prepareTransactionRequest** (moved to viem/actions). [fuente](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)

### TanStack Query 5.102/5.103/5.104 — deprecaciones

- **v5.102:** queryClient.query()/infiniteQuery() reemplazan fetchQuery/prefetchQuery/ensureQueryData (DEPRECATED). [fuente](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)
- **v5.103:** nuevos exports FocusManager, OnlineManager, TimeoutManager types. [fuente](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)
- **v5.104.x:** mismos deprecations que 5.102/5.103 — `fetchQuery`/`prefetchQuery`/`ensureQueryData` DEPRECATED. npm latest = 5.104.2. [fuente: TanStack Query CHANGELOG](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)

### Viem 2.56.x — seguro para CryptoDuels

Breaking changes 2.56.0 scoped a viem/tempo (no usado). [fuente](https://github.com/wevm/viem/releases/tag/viem%402.56.0)

**Deep dive (changelog completo, version history, plan de migración):** [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md)

## 15. Duplicate Tab Prevention (BroadcastChannel)

Dos capas: server-side `4002 ALREADY_CONNECTED` (tiene race condition) + client-side `useSessionGuard()` via `BroadcastChannel("cryptoduels_session")` (detecta ANTES de conectar WS). Modal "Ya tienes CryptoDuels abierto en otra pestaña".

**Anti-pattern:** solo server-side → flash de UI normal + disconnect abrupto.

**Deep dive:** [references/duplicate-tab-prevention.md](references/duplicate-tab-prevention.md)

---

## 16. Clipboard for Addresses

Toda direccion, duel ID y tx hash DEBE tener boton de copia. Patrón:

```tsx
async function copyToClipboard(text: string) {
  try { await navigator.clipboard.writeText(text); toast.success("Copiado"); }
  catch { toast.error("No se pudo copiar"); }
}
// <button onClick={() => copyToClipboard(address)} aria-label="Copiar direccion">
//   <CopySimple size={16} weight="light" />
// </button>
```

- Async, requiere HTTPS + user gesture. Sin fallback necesario (Ronin Wallet WebView lo soporta).
- Siempre try/catch — permission puede denegarse en contextos embebidos.

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/17-wagmi-v3-migration-notes-do-not-upgra.md`](references/17-wagmi-v3-migration-notes-do-not-upgra.md): 17. Wagmi v3 Migration Notes (DO NOT UPGRADE YET), 18. Ronin L2 (OP Stack) — Estado post-hardfork, 19. Programmatic Modal Control (useTantoModal), 20. Reference Map.
