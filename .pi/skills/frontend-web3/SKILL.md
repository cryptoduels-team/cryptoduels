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

> **Verificado: 2026-09-01** — refresh mensual, grupo `web3`.
> **Wagmi v3 (latest 3.7.7, 2026-08-27)**: Breaking changes from v2 (connectors as peer deps, hook renames, Tempo Amount, TX fixes). tanto-widget is still on Wagmi v2 — do NOT upgrade wagmi ahead of tanto-widget support. Pin `wagmi: ^2` in `package.json` (latest v2 is still 2.19.5, peer `viem: 2.x` — pin decision unchanged). 3.7.7 = patch only: fixes Tempo Zone action compatibility with viem 2.56.0 + Metro connector crash; bumps @wagmi/core 3.6.5, @wagmi/connectors 8.2.0 (min `accounts` peer 0.18). [fuente: wagmi 3.7.7 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.7), [fuente: wagmi 2.19.5 on npm](https://registry.npmjs.org/wagmi/2.19.5). See §14 and §17 for full migration map.
> **Viem 2.56.1 (latest stable, 2026-08-31)**: apps/web pinned `^2.55.19` (caret — resolves to 2.56.1). 2.56.0 breaking changes are scoped entirely to `viem/tempo` (`Abis.abis`→`Abis.all`, `viem/tempo/zones` exports moved into `viem/tempo`, curried Zone network factories → `Zone.from`, portal registries → `Addresses.zonePortal(id)`) — no impact on CryptoDuels (Tempo unused; approval/result-verification paths unaffected). Safe to ride the caret. [fuente: viem 2.56.0 release](https://github.com/wevm/viem/releases/tag/viem%402.56.0). 2.55.x patches still relevant: Isthmus gas estimation (#4290, HIGH para Ronin), withRetry + nonce expiring fix (#4949/#4967/#4980), EIP-4361 SIWE RFC3339 stricter (#4990), validateTypedData rejects non-standard uint/int aliases (#4961), tempoRefundRecipient rename, portalAddresses removed. See §14 and §17.
> **Viem v3 en el horizonte**: dist-tag `next` de npm apunta a `3.0.0-next.10` — major v3 aún no estable. [fuente: viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags). Cuando v3 se estabilice, re-evaluar el peer `viem: 2.x` de wagmi v2 y la compatibilidad de tanto-widget. Ver §14.
> **Tempo Amount objects (wagmi core #5188)**: token balance/allowance reads return `Amount` objects, not bare bigint/decimal. Relevant si se integra Tempo DeFi composability.
> **@wagmi/connectors 8.2.0** (Aug 2026): peer dependency packages for wagmi v3 connectors. Each connector now a separate package. See §17 for connector table.
> **tanto-widget 0.0.6** (GitHub releases, not on NPM yet — npm `latest` sigue 0.0.5, re-verificado 2026-09-01): `waypoint` config opcional, Saigon chainId `202601` corregido. Project tracks `^0.0.5`. [fuente: tanto-widget dist-tags en npm](https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags), [fuente: tanto-kit releases en GitHub](https://github.com/skymavis/tanto-kit/releases).
> **Ronin L2 completado**: Mainnet hardfork **completado 12-may-2026 (block 55,577,490)**. Skynet RPC **SUNSET** — migrar a Alchemy/Chainstack/dRPC. See §11 gotcha #13, §18.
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
- `multiInjectedProviderDiscovery` — EIP-6963 support (default `true`). Discovers all injected wallets without `window.ethereum` conflicts. **v3: renombrado a `providerDiscovery`** (#5128).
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

// Single read — balance
const { data: balance } = useReadContract({
  address: VAULT_ADDRESS, abi: vaultAbi,
  functionName: "balances", args: [userAddress],
  query: { enabled: !!userAddress, refetchInterval: 5_000 }, // post-L2: 5s (era 10s)
});
// balance is bigint — formatUnits(balance, 6) solo para display
```

- Para múltiples lecturas simultáneas (balance + inDuel + tier) → usar `useReadContracts` (§5b, 1 call)
- Post-L2: reducir `refetchInterval` a 3-5s (bloques 12x más rápidos)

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

## 5c. Pre-validate Writes con `useSimulateContract`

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

- Detecta reverts antes del modal de wallet (`InsufficientBalance`, `PlayerInDuel`, `TierNotActive`).
- Para `deposit` 2-step: no simular (allowance recién creada). Sí simular `withdraw`, `cancelDuel`.
- Ver §Error Handling Patterns en `references/wagmi-contract-patterns.md` para `simError` mapping.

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
| Confirming | "Waiting for confirmation..." + block animation | ~2-3s (post-L2) |
| Confirmed | Success toast/checkmark | Instant |
| Failed | Error message + retry button | Instant |

**Ronin timing (post-L2):** ~0.25s blocks, finality más rápida via L2 sequencer, ~8-9s total duel (VRF callback sigue igual). Reducir confirmación UI a ~2-3s.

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

## 10. Gas Estimation (EIP-1559 on Ronin — post-L2)

```typescript
import { useEstimateFeesPerGas } from "wagmi";

const { data: fees } = useEstimateFeesPerGas({ chainId: 2020 });
// fees?.maxFeePerGas — total (priority + basefee)
// fees?.maxPriorityFeePerGas — tip to sequencer
```

**Post-hardfork:** `priority_fee` floor = 20 gwei (se mantiene). `base_fee` dinámico (empieza 1 gwei). Total mínimo = 21+ gwei. No hardcodear total. Wagmi auto-estima en `useWriteContract` — sin cambios de código. **Nota:** viem 2.55.10+ fix base fee rounding (#4862) mejora precisión de gas estimation. viem 2.55.17+ Isthmus upgrade (#4290) mejora aún más con `getOperatorFee` del Gas Price Oracle para OP Stack L2s como Ronin. Transacciones post-upgrade pueden usar menos gas que antes.

---

## 11. Ronin-Specific Frontend Gotchas

1. **Waypoint Trial Mode**: Max 200 users, 50 RON total. Upgrade flow (verificado 2026-05): contactar al PoC de Sky Mavis para allowlist + aprobacion de la app. NO existe boton de "upgrade" en el Developer Console. Solicitar upgrade ANTES de marketing externo (riesgo: si llega a 200 usuarios, los siguientes onboardings fallan silenciosamente). Smart wallet onboarding +28% MAU vs +4% wallet tradicional (DappRadar Q1 2026) — justifica priorizar Waypoint.
2. **Trusted Domain**: Register in Ronin Ecosystem Projects GitHub repo — without this, users see "Unverified" warning
3. **RNS**: `useRnsName()` built into Tanto Widget, no extra library needed. `useRnsAddress()` para resolver nombre → dirección.
4. **Fiat on-ramp**: `@sky-mavis/waypoint/deposit` — Transak/Moonpay/Ramp. Address prefix `ronin:` for Ramp
5. **Gas sponsoring**: Contact Ronin for $20k grant — config only, no frontend code
6. **CSP headers**: WalletConnect + Waypoint need CSP exceptions in Next.js config
7. **Next.js webpack fix**: `fs: false, net: false, tls: false` + externals for WalletConnect
8. **L2 completado (OP Stack)**: Hardfork completado **12-may-2026, block 55,577,490**. Chain ID 2020 sin cambios. Bloques 12x más rápidos (~0.25s). See §18
9. **RPC limits**: 100 req/s public, dedicated provider for production. Use `batch.multicall` to reduce calls
10. **BigInt to JSON**: `JSON.stringify` throws on BigInt — always convert to string first
11. **EIP-6963**: Tanto Widget enables `multiInjectedProviderDiscovery` by default — no `window.ethereum` conflicts with other wallets
12. **`createAccountOnConnect`**: New TantoProvider flag — auto-creates Ronin Account on connect (Referral Program). Requires `clientId`
13. **Skynet RPC SUNSET** — Sky Mavis sunseteó Skynet. Migrar `transports` a `fallback([http(ALCHEMY_URL), http("https://ronin.drpc.org")])`. Providers: **Alchemy** (free 300M CU), **Chainstack** (free 3M req), **dRPC** ($49+/mo). Config de wagmi completa en `references/wagmi-viem-versions-2026.md` → sección "Plan de migracion sugerido".

---

## 12. Anti-Patterns

| Anti-Pattern | Correct |
|-------------|---------|
| `approve(MaxUint256)` (unlimited) | `approve(exactAmount)` — exact per deposit |
| Trust WS data for result | Verify against `DuelResolved` on-chain event |
| `number` for USDC amounts | `BigInt` always, `formatUnits` only for display |
| Event subscriptions from frontend | All via backend worker (RPC limit 100 subs/day) |
| Hardcode TOTAL gas at 20 gwei | Usar `useEstimateFeesPerGas`. Priority floor=20gwei, base_fee dinámico — total > 20gwei. |
| `useEffect` to init WS | Custom hook `useWebSocket` with cleanup + reconnect |
| Render balance unformatted | `formatUnits(balance, 6)` + show max 2 decimals |
| `JSON.stringify(bigintValue)` | Convert to string first: `balance.toString()` |
| Upgrade wagmi to v3 | Pin to wagmi v2.x — tanto-widget requires v2. v3 renames hooks and changes connectors API. |
| Import from `viem/experimental` (EIP-7702) | EIP-7702 stabilized — import from `viem` or `viem/utils` directly |
| Skip `batch.multicall` on publicClient | Enable it — reduces Ronin RPC calls significantly (100 req/s limit) |
| Ignore EIP-6963 | tanto-widget `multiInjectedProviderDiscovery: true` (default) handles it — no `window.ethereum` conflicts |
| Usar Skynet RPC en producción | Skynet SUNSET — migrar a Alchemy/Chainstack/dRPC (ver §11 gotcha #13) |
| N llamadas `useReadContract` independientes | Usar `useReadContracts` (batch multicall) — una sola RPC call para múltiples lecturas |

---

## 13. EIP-712 vs SIWE (personal_sign)

**Decision CryptoDuels: usar SIWE** (`personal_sign` / EIP-191) para auth. Más simple, soportado por tanto-widget v2, replay-protection built-in (nonce, domain, expiry). Migrar a EIP-712 solo si Ronin Gold Standard lo exige o si se agregan meta-transacciones.

**Deep dive (tabla comparativa, tradeoffs, anti-patrones):** [references/eip712-vs-siwe.md](references/eip712-vs-siwe.md)

---

## 14. Wagmi v3 & Viem v2 Updates (2026)

> **Verificado 2026-09-01:** `wagmi` pin `^2` (latest v2 2.19.5; v3 no usar — tanto-widget en v2; v3 latest 3.7.7), `viem` pin `^2.55.19` en apps/web (latest stable 2.56.1 — breaking 2.56.0 solo `viem/tempo`, sin impacto; ver §Viem 2.56.x abajo), `tanto-widget ^0.0.5` (0.0.6 solo GitHub releases), `@wagmi/connectors 8.2.0`.

Habilitar multicall en `createPublicClient` para reducir RPC calls (límite Ronin 100 req/s):
```typescript
const client = createPublicClient({ chain: ronin, transport: http(), batch: { multicall: { wait: 16 } } });
```

### Viem 2.55.x — Features nuevas para CryptoDuels

- **Isthmus upgrade — improved gas estimation (#4290, 2.55.17):** `getOperatorFee` del Gas Price Oracle mejora gas estimation precision para OP Stack L2s como Ronin. **Impacto directo:** transacciones de operator wallet y UX de estimación de gas en frontend pueden usar gas más preciso. [fuente: viem PR #4290](https://github.com/wevm/viem/pull/4290)
- **Batched concurrent multicall** (viem 2.55.5): `multicall` actions se ejecutan concurrentemente en un solo aggregate call — mejor performance para queries de balances múltiples. Se activa automáticamente cuando se usa `batch.multicall` en `createPublicClient`. Sin cambios de código requeridos, pero las lecturas de balances múltiples (ej. `useReadContracts` con 5+ contratos) son más rapidas. [fuente: viem PR #4865](https://github.com/wevm/viem/pull/4865)
- **EIP-1898 `blockHash` + `requireCanonical`** (viem 2.55.1): `verifySiweMessage` ahora acepta `blockHash` (block hash para pinning) y `requireCanonical` (solo blocks canonicos). Para CryptoDuels: no es aplicable en el flujo actual de SIWE server-side (el nonce se genera y verifica en el worker), pero relevante si se agrega on-chain signature verification en el futuro. [fuente: viem PR #4823](https://github.com/wevm/viem/pull/4823)
- **OP Stack deposit receipts** (viem 2.55.0): `depositNonce` y `depositReceiptVersion` en transaction receipts. Para CryptoDuels: util si se implementa cross-chain deposits via Ronin bridge en el futuro. [fuente: viem PR #4817](https://github.com/wevm/viem/pull/4817)

### Viem 2.55.x — Patch fixes (2.55.8–2.55.18)

- **Isthmus gas precision (#4290, HIGH):** getOperatorFee del Gas Price Oracle mejora estimación para OP Stack L2s. **Impacto en Ronin:** más precisión en gas estimation para operator wallet y frontend. [fuente: viem PR #4290](https://github.com/wevm/viem/pull/4290)
- **base fee rounding (#4862, CRITICAL):** `estimateFeesPerGas` usaba `Math.ceil` para base fee → sobreestimaba gas EIP-1559. Fix: `Math.round`. **Impacto en Ronin:** transacciones que usaban `useEstimateFeesPerGas` o estimaciones manuales podían pagar gas de más. Post-fix: estimación más precisa, menor gas gastado. `useWriteContract` de wagmi usa esto internamente → mejora automática para todas las transacciones. [fuente: viem PR #4862](https://github.com/wevm/viem/pull/4862)
- **withRetry + nonce expiring fix (#4967, #4980):** `withRetry` fixed para no colgarse con expiring nonces y preservar nonce correcto. Impacto: operator wallet stability mejorada, previene double-spend por nonces expirados. [fuente: viem PR #4967](https://github.com/wevm/viem/pull/4967), [PR #4980](https://github.com/wevm/viem/pull/4980)
- **withRetry hanging fix (#4949):** `withRetry` se colgaba si el callback de retry lanzaba error. Fix: error se propaga correctamente. Impacto bajo en CryptoDuels (no se usa `withRetry` directamente), pero mejora estabilidad general. [fuente: viem PR #4949](https://github.com/wevm/viem/pull/4949)
- **EIP-4361 SIWE stricter validation (#4990, 2.55.16):** `verifySiweMessage` ahora enforce RFC 3339 date-time strings. Impacto bajo — backend SIWE propio, frontend usa tanto-widget. [fuente: viem PR #4990](https://github.com/wevm/viem/pull/4990)
- **validateTypedData rejects non-standard uint/int aliases (#4961, 2.55.11):** Mejora EIP-712 security — rejects `uint256` alias para `uint256` standard. Impacto: si se integran meta-transacciones o sign typed data desde frontend, verificar que ABI no use aliases no-standard. [fuente: viem PR #4961](https://github.com/wevm/viem/pull/4961)

### Viem 2.56.x (ago 2026) — breaking scoped a `viem/tempo`, seguro para CryptoDuels

- **viem 2.56.0 (2026-08-26):** todos los breaking changes viven en `viem/tempo`: `Abis.abis` renombrado a `Abis.all`, exports de `viem/tempo/zones` movidos a `viem/tempo`, factories de red Zone curried reemplazadas por `Zone.from`, portal registries reemplazadas por `Addresses.zonePortal(id)`. CryptoDuels no importa `viem/tempo` — las rutas de approval USDC (`apps/web/src/wallet/`) y verificación de `DuelResolved` (`games/`) no se tocan. El pin `^2.55.19` del workspace ya resuelve a 2.56.1. [fuente: viem 2.56.0 release](https://github.com/wevm/viem/releases/tag/viem%402.56.0)
- **viem 2.56.1 (2026-08-31):** patch sobre 2.56.0, latest stable. [fuente: viem releases](https://github.com/wevm/viem/releases)
- **viem `3.0.0-next.10` (dist-tag `next`):** un major v3 se acerca; aún no estable. Implicación CryptoDuels: wagmi v2 fija peer `viem: 2.x`, así que hoy el `next` no afecta al workspace. Cuando v3 estables, la migración wagmi-v3-bloqueada-por-tanto-widget (§17) pasa a depender también del rango viem de wagmi v3 — monitorizar antes de cualquier bump mayor. [fuente: viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags)

### Viem 2.55.8 — Breaking: removed `portalAddresses`

- `portalAddresses` removido de `viem/tempo`. Si se usaba para Tempo DeFi composability, migrar a `withRelay` (reemplazo de `withFeePayer`, deprecated). No relevante para CryptoDuels (no se usa Tempo). [fuente: viem release notes](https://github.com/wevm/viem/releases/tag/viem%402.55.8)

### Viem — `recoveryRecipient` → `tempoRefundRecipient`

- Renamed en `viem/tempo` (Tempo Earn). Impacto bajo — CryptoDuels no usa Tempo Earn directamente. [fuente: viem PR #5016](https://github.com/wevm/viem/pull/5016)

**Deep dive (changelog, eth_getLogs split point, Skynet config, plan de migración):** [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md)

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

## 17. Wagmi v3 Migration Notes (DO NOT UPGRADE YET)

> **Wagmi v3.7.7** (latest, 2026-08-27) tiene BREAKING CHANGES vs v2; 3.7.7 en sí es patch-only (Tempo Zone compat con viem 2.56.0 + Metro connector crash fix; @wagmi/core 3.6.5, @wagmi/connectors 8.2.0). tanto-widget sigue en v2 — pin `wagmi: ^2`. [fuente: wagmi 3.7.7 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.7)

### Breaking changes resumidos

1. **Connectors como peer deps** (#4857): cada connector requiere instalar dep externa. MetaMask: `@metamask/sdk` → `@metamask/connect-evm` (#5190).
2. **Hook renames**: `useAccount` → `useConnection`, `useSwitchAccount` → `useSwitchConnection`, `watchAccount` → `watchConnection`, `switchAccountMutationOptions` → `switchConnectionMutationOptions`.
3. **Tempo Amount objects** (#5188): balance/allowance reads retornan `Amount { raw, decimals, symbol }`, no bigint.
4. **TS ≥5.9.3** requerido (antes 5.0.4).
5. **`waitForTransactionReceipt` reverted fix** (#5190): ahora bounded — no se queda pending para reverted txs con fallback transports.
6. **`getTransaction` index:0 fix** (#5197): query disabled para index 0 (first tx in block).
7. **Transfer action rename** (#5121): `Actions.wallet.send` → `Actions.wallet.transfer`, `useSend` → `useTransfer`. CryptoDuels usa `useWriteContract` + `writeContractAsync` de Wagmi core → sin impacto.
8. **`signTransaction` action nuevo** (#4995): nuevo action en Wagmi core para firmar transacciones sin enviar. CryptoDuels no requiere — se envian directo via `useWriteContract`.
9. **`writeContractSync` action nuevo** (#dfe79042): version sync de `writeContract`. CryptoDuels usa async patterns → sin impacto.
10. **Tempo: `getDepositStatus` removido** (#5204): `useDepositStatus` removido → usar `useWaitForTempoBlock`. `Hooks.zone.useDepositStatus` eliminado. CryptoDuels no usa Tempo DeFi → sin impacto.
11. **`porto` connector removed** (#5214): connector legacy eliminado de Wagmi. CryptoDuels no lo usa.
12. **EIP-6963 provider setup** (#5128): v3 cambia de `multiInjectedProviderDiscovery` a `providerDiscovery` en `getDefaultConfig()`. CryptoDuels: `providerDiscovery: true` (default) reemplaza `multiInjectedProviderDiscovery: true`.

### Cuando migrar

- Esperar release de tanto-widget compatible con wagmi v3.
- Watch: `skymavis/tanto-kit` releases.
- Planificar en sprint dedicado — no hotfix.

### Full migration guide

- Docs: `https://wagmi.sh/core/guides/migrate-from-v2-to-v3`
- PR de conectores: `https://github.com/wevm/wagmi/pull/4857`
- TX reverted fix: `https://github.com/wevm/wagmi/pull/5190`
- getTransaction index:0 fix: `https://github.com/wevm/wagmi/pull/5197`
- Tempo Amount: `https://github.com/wevm/wagmi/pull/5188`
- Transfer action rename: `https://github.com/wevm/wagmi/pull/5121`
- signTransaction action: `https://github.com/wevm/wagmi/pull/4995`
- writeContractSync action: `https://github.com/wevm/wagmi/commit/dfe790426d5ac24d55eacdf8d0193292de801911`
- Tempo `useDepositStatus` → `useWaitForTempoBlock`: `https://github.com/wevm/wagmi/pull/5204`
- `porto` connector removed: `https://github.com/wevm/wagmi/pull/5214`
- EIP-6963 provider setup: `https://github.com/wevm/wagmi/pull/5128`

**Deep dive (versiones, eth_getLogs split, plan de migracion):** [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md)

---

## 18. Ronin L2 (OP Stack) — Estado post-hardfork

**Completado 12-may-2026, block 55,577,490.** Saigon migró el 5-feb-2026 (block 45,528,550).

| Aspecto | Impacto frontend |
|---------|-----------------|
| Chain ID 2020 | Sin cambios — no tocar config |
| Saigon chainId 202601 | Ya configurado en tanto-widget 0.0.5 |
| Bloques ~0.25s (12x más rápidos) | Reducir `refetchInterval` de 10s → 3-5s en lecturas de balance |
| Confirmaciones más rápidas | Actualizar estimaciones de UX en §9 |
| Gas pricing EIP-1559 + L1 data fee | Wagmi auto-estima — sin cambios de código |
| `eth_getLogs` no puede cruzar boundary | Split en dos ranges si hay queries históricas (ver §14 reference) |
| Skynet RPC SUNSET | Migrar a Alchemy/Chainstack/dRPC (ver §11 gotcha #13) |

---

## 19. Programmatic Modal Control (useTantoModal)

```tsx
import { useTantoModal } from "@sky-mavis/tanto-widget";
const { open, show, hide } = useTantoModal();
// show() / hide() — abrir/cerrar el modal de wallet programáticamente
// open — boolean estado actual
// Usar desde CTAs personalizados: deposit page, game lobby prompt
```

---

## 20. Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/tanto-widget-setup.md](references/tanto-widget-setup.md) | Provider tree, config, SSR, theming, webpack fix | Setting up wallet |
| [references/wagmi-contract-patterns.md](references/wagmi-contract-patterns.md) | Full hooks with types and error handling | Writing contract calls |
| [references/duplicate-tab-prevention.md](references/duplicate-tab-prevention.md) | `useSessionGuard()` hook, `SessionGuardGate`, BroadcastChannel | Duplicate tab detection |
| [references/wagmi-viem-versions-2026.md](references/wagmi-viem-versions-2026.md) | Versions table, v2→v3 hooks rename, viem changelog, eth_getLogs split points, plan de migración | Planning a wagmi/viem/tanto bump |
| [references/eip712-vs-siwe.md](references/eip712-vs-siwe.md) | Tabla comparativa EIP-712 vs SIWE, tradeoffs, anti-patrones | Evaluando estándar de firma |
| [references/game-plugin-system.md](references/game-plugin-system.md) | GamePlugin interface, registry, interpretResult, WS client + SIWE | Game plugins, WS client |
| `money-decimal-handling` skill | BigInt, parseUnits, formatUnits, fee math | Any USDC calculation |
| `ws-protocol` skill | WS server-side, SIWE server verification, reconnect | Integrating WS |
| `docs/SPEC.md` §7 | Frontend spec, pages, routing | General reference |
| `docs/RONIN.md` | Ecosystem, addresses, SDKs | Ronin-specific config |
| `docs/GAMES.md` | Game logic, seed-to-result | Game plugins |
