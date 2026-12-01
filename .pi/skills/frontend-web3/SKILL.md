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

> **Verificado: 2026-11-24** — bump de viem npm `latest` 2.58.0 → **2.58.4** (sin breaking entre 2.57.16 y 2.58.4), framing legacy de wagmi v2, `iterateLogs` (viem 2.57.18). Refresh previo 2026-11-17 (wagmi 3.7.11, TanStack Query 5.108.0) y semántica de `queryClient.query()`.
> **Wagmi: v3 es la línea vigente** — dist-tag `latest` de npm = **3.7.11 (2026-11-03)**, patch que solo sube `@wagmi/core` 3.6.9 y `@wagmi/connectors` 8.2.4. Las docs de v2 pasaron a **legacy** en `2.x.wagmi.sh/react`. **CryptoDuels sigue en `wagmi: ^2`** (latest v2 = 2.19.5) porque `@sky-mavis/tanto-widget@0.0.5` declara peer `wagmi: 2.x` **y** `viem: 2.x`: el bloqueo es de peer range de tanto-widget, no de estabilidad de v3. Los renames de v3 que sí tocan este repo están en §14. [fuente: wagmi releases](https://github.com/wevm/wagmi/releases), [fuente: npm dist-tags](https://registry.npmjs.org/-/package/wagmi/dist-tags), [fuente: migration guide v2→v3](https://wagmi.sh/react/guides/migrate-from-v2-to-v3)
> **Viem: apps/web pin `2.57.16` (exacto)**; npm `latest` = **2.58.4 (2026-11-21)** — sin breaking changes entre 2.57.16 y 2.58.4 (todos minor/patch); 2.58.0 añade mejoras de perf en ABI encode/decode, event logs, RLP, formatters, request batching, multicall y `prepareTransactionRequest`, y acota las caches de `withCache` y del network cache EIP-1559 de `prepareTransactionRequest` (crecían una entrada por cliente). Los breaking de 2.57.x siguen aplicando: entrypoints modulares REMOVED, `logIndex`/`transactionIndex` `bigint`→`number`, `prepareRequest`→`prepareTransactionRequest`. [fuente: viem 2.58.0 release](https://github.com/wevm/viem/releases/tag/viem%402.58.0), [fuente: package.json apps/web], [fuente: viem migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)
> **TanStack Query: apps/web pin `^5.107.1`**, npm `latest` = **5.108.0**. `fetchQuery`/`prefetchQuery`/`fetchInfiniteQuery`/`prefetchInfiniteQuery`/`ensureQueryData` DEPRECATED → `queryClient.query()` / `queryClient.infiniteQuery()`; equivalente de `ensureQueryData` = `query({ ...options, staleTime: 'static' })`; de `prefetchQuery` = `query(...).catch(noop)`. `query()` resuelve con el **dato** (no un `Query`) y **desactiva retry por defecto**. Detalle y radio de impacto en §14. [fuente: QueryClient API](https://tanstack.com/query/latest/docs/reference/QueryClient), [fuente: query-core CHANGELOG 5.102.0](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md)
> **Viem v3 en el horizonte**: dist-tag `next` = `3.0.0-next.15` — major v3 aún no estable. [fuente: viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags). Cuando estabilice, re-evaluar el peer `viem: 2.x` de tanto-widget junto con la migración de wagmi v3 (§14).
> **Tempo Amount objects (wagmi core #5188)**: token balance/allowance reads return `Amount` objects, not bare bigint/decimal. Relevant si se integra Tempo DeFi composability.
> **@wagmi/connectors 8.2.4** (Nov 2026): peer dependency packages for wagmi v3 connectors. Each connector now a separate package. See §17 for connector table.
> **tanto-widget 0.0.6** (GitHub releases, not on NPM yet — npm `latest` sigue 0.0.5, re-verificado 2026-11-17): `waypoint` config opcional, Saigon chainId `202601` corregido. Project tracks `^0.0.5`. [fuente: tanto-widget dist-tags en npm](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags), [fuente: tanto-kit releases en GitHub](https://github.com/skymavis/tanto-kit/releases).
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

## 5d. `useQueueEntry` — la entrada on-chain de la cola (ADR-0036)

`apps/web/src/queue/useQueueEntry.ts` lee `queueEntryOf(address)` y devuelve `{ entry, error, isLoading, refetch }`.
`entry` es `QueueEntryInfo | null` (`{ amount, expiresAt, tier, gameType, secondsRemaining, active }`). Es `null` sin wallet conectada, con la lectura **en vuelo** (`entryRaw` aún `undefined`), lectura fallida o parse inválido; una entrada a ceros **no** es `null`: llega como `{ amount: 0n, active: false }` (QE.5, `apps/web/src/queue/useQueueEntry.test.ts:189-203`, assert en `:202`). La distinción correcta es «en vuelo» (`isLoading`, o `entry === null`) frente a «en cola = false» (`entry !== null && !entry.active`, expuesto como `noLiveEntry`) — así lo hace el gate S5 (`apps/web/src/matchmaking/ui/LiveMatchmaking.tsx:98-99`).

- **Refetch**: `staleTime: 5_000` + `useWatchContractEvent` sobre `QueueEntered` y `QueueLeft`, filtrando por el propio jugador (`apps/web/src/queue/useQueueEntry.ts:110-124`). Sin `refetchInterval`: la entrada la mueve tu propia tx, otra pestaña, o el `releaseExpiredEntry` permissionless (`contracts/contracts/CryptoDuelsVaultQueue.sol:146-154`, emite `QueueLeft`), y el watch cubre esos tres. **`QueueRenewed` es un emisor NO cubierto hoy**: `renewEntry()` lo emite (`CryptoDuelsVaultQueue.sol:54`, `:161-169`), el hook no tiene fragmento para él, y `apps/web/src/queue/use-queue-write.ts:125-131` envía la renovación sin invalidación post-confirmación — tras renovar, el countdown puede congelarse en 0:00 con la entrada viva hasta el próximo refetch. **`DuelCreated` es otro emisor NO cubierto**, y el del caso más común de desaparición de una entrada viva: `createDuelFromQueue` consume ambas marcas vía `_consumeQueueEntry` (`contracts/contracts/CryptoDuelsVaultQueue.sol:221-222`, borrado en `:283-285`) y emite solo `DuelCreated` (`:263`) — **no** `QueueLeft`, que solo sale de `leaveQueue` (`:131`) y `releaseExpiredEntry` (`:153`). Tras crear el duelo el snapshot puede seguir activo hasta el próximo refetch (staleTime 5s al remontar); el S5 lo neutraliza porque `found`/`committing` están exentos.
- **`active` se calcula en el parse** (`now < expiresAt && amount > 0n`) contra el reloj del cliente, y **no se re-deriva** cuando el TTL on-chain vence con la página quieta: el snapshot sigue diciendo `active: true` (y `secondsRemaining` congelado) hasta el próximo refetch.
- **No añadas `refetchInterval` sin un emisor que lo justifique**: si añades un emisor nuevo al contrato (p. ej. `QueueRenewed`), añade su watch o acepta el residual documentado. El sweeper del worker borra la key de Redis, **no** la entrada on-chain (`apps/worker/src/matchmaking/redis-queue.ts:256`), así que el hueco residual — un snapshot `active` rancio hasta el próximo refetch — existe y está acotado por `isReadyFor` como autoridad final on-chain al construir el duelo (`CryptoDuelsVaultQueue.sol:275`). Cada poll extra es un `eth_call` por jugador e intervalo, y el techo lo mide tu endpoint.
- **Consumidores**: el lobby (sin entrada viva el clic se corta en `handleSearch` y muestra el hint, `apps/web/src/lobby/ui/LobbyContentInner.tsx:221-224` y `:338-339`; el botón solo se deshabilita por `canSearch`/`entryLoading`, `:334`) y el gate S5 de `/matchmaking`, que no envía `queue:join` sin entrada viva (`apps/web/src/matchmaking/ui/LiveMatchmaking.tsx:225-246`) y rebota a `/lobby` con `replace` (`:266`). Ambos heredan la semántica de `active` — si cambia el parse, cambian los dos gates.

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

> **viem 2.57.17 parseEventLogs filter fix:** Antes, cuando event filters en JavaScript eran números (no bigint) y los valores decodeados eran bigints, `parseEventLogs` dropaba los matches. Esto afectaba el patrón de verificación on-chain (§6). apps/web fija `2.57.16`: **este fix entra con el próximo bump del pin** (`2.57.17+` o `2.58.4`). [fuente: viem 2.57.17 release — PR #5428](https://github.com/wevm/viem/releases)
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

**Un hook de escritura debe exponer un resultado tipado — no `void`.** El patrón del
repo es `QueueWriteOutcome = 'confirmed' | 'failed' | 'sent'`
(`apps/web/src/queue/use-queue-write.ts`): `confirmed` = recibo minado y verificado,
`failed` = no hay escritura utilizable (rechazo previo al envío, recibo minado con
revert, o falta de wallet/RPC), `sent` = el hash existe y la confirmación no pudo
verificarse (reintentar revierte si el primero confirmó). El llamador navega solo con `confirmed`
(`apps/web/src/lobby/ui/LobbyContentInner.tsx`) y nunca reintenta `sent` (un segundo
`enterQueue` revierte si el primero confirmó). Un write que devuelve `void` hace la
puerta vacua: un reject o un revert navegan igual (defecto JD-A-1, PR #1775).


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
| Upgrade wagmi to v3 sin tanto-widget | Pin wagmi v2.x — tanto-widget 0.0.5 declara peer `wagmi: 2.x`; v3 es estable, el bloqueo es de peer range (§14) |
| Ignorar batch.multicall | Habilitar en publicClient — reduce llamadas RPC (limite 100 req/s) |
| Enmascarar en el e2e un estado optimista que se resetea (re-clic del tier para rehabilitar "Buscar oponente") | Arreglar la persistencia del estado en el componente, no el test. El spec lo describe tal cual — "the optimistic tier state can reset while the waiting card mounts, leaving the search button disabled" — y lo tapa con un re-clic (`apps/web/e2e-integration/03-two-player-match.saigon.integration.spec.ts:98-102`): gap registrado, causa raíz **pendiente**. Lo único verificado: en `handleSelectTier` el valor optimista se escribe fuera de la transición (`setOptimisticTierId(id)`, `LobbyContentInner.tsx:208`) y dentro solo va `setSelectedTierId(id)` (`:209-211`), y las transiciones se interrumpen, no se descartan. Con `selectedTierId` a `null`, `canSearch` es false (`:234`) y el jugador ve el botón muerto — no lo conviertas en el patrón |

---

## 13. EIP-712 vs SIWE (personal_sign)

**Decision CryptoDuels: usar SIWE** (`personal_sign` / EIP-191) para auth. Más simple, soportado por tanto-widget v2, replay-protection built-in (nonce, domain, expiry). Migrar a EIP-712 solo si Ronin Gold Standard lo exige o si se agregan meta-transacciones.

**Deep dive (tabla comparativa, tradeoffs, anti-patrones):** [references/eip712-vs-siwe.md](references/eip712-vs-siwe.md)

---

## 14. Wagmi v3 & Viem Updates (2026)

> **Verificado 2026-11-24:** wagmi `^2` (v3 = línea vigente 3.7.11, bloqueado por peer `wagmi: 2.x` de tanto-widget), viem pin `2.57.16` (latest 2.58.4), tanto-widget `^0.0.5`, TanStack Query `^5.107.1` (latest 5.108.0).

### Wagmi v3 — renames que tocan este repo

v3 no es "inestable": es la línea actual de npm, y v2 es hoy la línea **legacy** (`2.x.wagmi.sh`): mantener el pin `^2` es **deuda conocida** mientras tanto-widget no publique peer v3 — el coste de migración ya está inventariado abajo y en §17, y migrar a v3 **no obliga a mover viem** (`@wagmi/core` 3.6.9 declara peer `viem: 2.x`). [fuente: @wagmi/core 3.6.9 en npm](https://registry.npmjs.org/@wagmi/core/3.6.9)

Cuando tanto-widget publique peer v3, el diff mínimo en `apps/web/src` es este:

| Uso actual en CryptoDuels | v3 |
|---|---|
| `useAccount()` (`ws/hooks/useWebSocket.ts`, `wallet/providers/Web3WalletBridge.tsx`, `wallet/providers/IntegrationWalletBridge.tsx`, `test/wagmi-harness.tsx`) | `useConnection()` |
| `useConnect().connectors` (`Web3WalletBridge`, `MockWalletProvider`) | `useConnectors()` |
| `useReconnect().connectors`, `useDisconnect().connectors` | `useConnectors()` / `useConnections().map(c => c.connector)` |
| `useSwitchChain().chains` | `useChains()` |
| `connectAsync` / `writeContractAsync` | `mutateAsync` (`mutate` para el sync) |
| TypeScript ≥ 5.0.4 | TypeScript ≥ 5.9.3 |
| Connectors incluidos en el paquete | peer deps opcionales: `@metamask/connect-evm`, `@walletconnect/ethereum-provider`, `@coinbase/wallet-sdk`… |

[fuente: migration guide v2→v3](https://wagmi.sh/react/guides/migrate-from-v2-to-v3), [fuente: wagmi 3.7.11 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.11)

Habilitar multicall:
```typescript
const client = createPublicClient({ chain: ronin, transport: http(), batch: { multicall: { wait: 16 } } });
```

### Viem 2.57.x — Breaking Changes (CRITICAL)

1. **Entrypoints modulares REMOVED:** imports de viem/abi, viem/contract, viem/public → viem directamente. [fuente](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)
2. **logIndex/transactionIndex bigint → number:** revisar parseEventLogs outputs. [fuente](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)
3. **prepareRequest → prepareTransactionRequest** (moved to viem/actions). [fuente](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)

### TanStack Query v5 — métodos imperativos deprecados (semántica nueva)

`fetchQuery`, `fetchInfiniteQuery`, `prefetchQuery`, `prefetchInfiniteQuery` y `ensureQueryData` están DEPRECATED desde query-core 5.102.0 y se eliminan en el próximo major. El reemplazo no es drop-in: cambia el contrato.

```typescript
// ANTES — prefetch en un Server Component / loader
await queryClient.prefetchQuery({ queryKey, queryFn });
const data = await queryClient.ensureQueryData({ queryKey, queryFn });

// DESPUÉS — noop = () => {}
await queryClient.query({ queryKey, queryFn }).catch(noop);          // prefetch
const data = await queryClient.query({ queryKey, queryFn, staleTime: 'static' }); // ensure
```

- `query()` / `infiniteQuery()` devuelven `Promise<TData>`: resuelven con el dato (con `select` aplicado) o **rechazan** con el error. No encadenes `.data`.
- **`retry` desactivado por defecto** (`retry: false`) en `query()`: no hay componente que reciba el throw y reintente por re-render. Un prefetch que antes reintentaba 3 veces ahora falla a la primera — bien para miles de prefetch concurrentes (sin tormenta de retries contra el RPC de Ronin), mal si esperabas el retry implícito.
- Opciones de observer excluidas de `query()`: `enabled`, `refetchInterval*`, `refetchOn*`, `throwOnError`, `suspense`, `placeholderData`.
- También v5: `cacheTime` → `gcTime`; `useErrorBoundary` → `throwOnError`; `onSuccess`/`onError`/`onSettled` eliminados de `useQuery` (siguen en mutaciones). Si aparece uno de esos nombres en un hook de `apps/web`, es código de v4.

A 2026-11-17 no queda ningún `queryClient.fetchQuery`/`prefetchQuery`/`ensureQueryData` en `apps/web/src`; la regla `frontend-web3/no-deprecated-queryclient-methods` lo mantiene así.

[fuente: QueryClient API — deprecations](https://tanstack.com/query/latest/docs/reference/QueryClient), [fuente: query-core CHANGELOG 5.102.0](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md), [fuente: migrating to v5](https://tanstack.com/query/latest/docs/framework/react/guides/migrating-to-v5)

### Viem 2.56.x–2.58.x — seguro para CryptoDuels

Breaking changes 2.56.0 scoped a `viem/tempo` (no usado). [fuente](https://github.com/wevm/viem/releases/tag/viem%402.56.0)

**2.58.0 (2026-11-17)** — minor sin breaking: perf en ABI encode/decode (incl. `parseEventLogs`/`decodeEventLog`), event logs, RLP, hex/data utils, formatters, request batching, IPC, `multicall` y transaction preparation; las caches de `withCache` y del network cache EIP-1559 de `prepareTransactionRequest` quedan acotadas (antes crecían una entrada por cliente — fuga en sesiones largas de dashboard). **2.58.1–2.58.4**: minor/patch sin breaking; latest = **2.58.4 (2026-11-21)**. [fuente: viem releases](https://github.com/wevm/viem/releases), [fuente: viem 2.58.0 release](https://github.com/wevm/viem/releases/tag/viem%402.58.0)

**2.57.18:** `iterateLogs` + `blockRange` en `getLogs` — paginación automática de bloques y división de páginas que el RPC rechace; relevante para el límite Ronin de 200 bloques por `getLogs` (deep dive §6 y skill `on-chain-event-listener` en el worker). [fuente: viem 2.57.18 release](https://github.com/wevm/viem/releases)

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
