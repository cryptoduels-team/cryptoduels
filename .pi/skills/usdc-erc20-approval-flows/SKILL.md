---
name: usdc-erc20-approval-flows
description: ERC-20 USDC approval patterns for CryptoDuels — exact approval (NEVER unlimited), 2-step approve+deposit flow, parseEventLogs on-chain event verification (Approval+Deposited), useSimulateContract pre-validation, allowance checks, revocation, BigInt/parseUnits, Wagmi v2 + viem 2.55.x/2.56.x. CCIP Bridged Ronin USDC has no permit/Permit2/EIP-3009 — classic approve only. See references/approval-alternatives.md for Permit2/ERC-7674/EIP-7702/EIP-5792, front-running mitigation, roadmap.
trigger: "cuando trabajes con aprobacion USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend"
scope: web3
auto_invoke:
  - "implementar approve USDC"
  - "deposit flow con ERC-20 approval"
  - "manejar allowance antes de deposit"
  - "approve + deposit en 2 pasos"
  - "verificar allowance on-chain"
  - "revocar aprobacion USDC"
  - "simular approve antes de enviar"
  - "useSimulateContract ERC-20"
  - "front-running approval mitigation"
  - "batch approve + deposit"
  - "verificar evento Approval on-chain"
  - "parseEventLogs verificacion deposito"
  - "getAllowance con token symbol"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/deposit/**"
    - "**/approval/**"
    - "**/usdc/**"
    - "**/wallet/**/*.tsx"
    - "**/useDeposit*"
    - "**/useApproval*"
    - "**/useAllowance*"
    - "**/DepositButton*"
    - "**/DepositForm*"
  bashPattern:
    - "approve"
    - "allowance"
    - "deposit"
    - "parseUnits"
    - "erc20"
    - "transferFrom"
    - "simulateContract"
    - "useWriteContracts"
    - "temporaryApprove"
  priority: 85
---

> Verificado: 2026-09-01 (Wagmi v2.x, viem 2.55.x–2.56.1 — `useSimulateContract` + `useWriteContract` canonico; `parseEventLogs` para verificacion on-chain; CCIP Bridged USDC en Ronin sin permit/EIP-3009; viem latest estable 2.56.1, dist-tag `next` = 3.0.0-next.10; wagmi v3 latest 3.7.7, wagmi v2 latest 2.19.5 con peer `viem: 2.x`; tanto-widget 0.0.6 actual)
>
> **Breaking: wagmi 3.7.4 removio `Hooks.zone.useDepositStatus` → migrar a `useWaitForTransactionReceipt` (fuente: https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.4). viem 2.54.0 cambio critico: ERC-20 token actions ahora resuelven simbolo desde `Client.tokens[]` array, no de chain config (fuente: https://github.com/wevm/viem/releases/tag/viem%402.54.0). viem 2.56.0 anade breaking SOLO en `viem/tempo` (`Abis.abis`→`Abis.all`, exports `viem/tempo/zones` movidos a `viem/tempo`, factories curried → `Zone.from`) — Tempo no se usa en CryptoDuels; approval/`parseEventLogs` no se ven afectados (fuente: https://github.com/wevm/viem/releases/tag/viem%402.56.0). El proyecto sigue en wagmi v2 — NO actualizar a v3 sin evaluar breaking changes.**

# USDC ERC-20 Approval Flows — CryptoDuels

Exact approval, 2-step deposit UX, allowance management, error handling. Wagmi v2 + viem on Ronin. Nuero aqui; alternativas (Permit2/ERC-7674/batch) en `references/approval-alternatives.md`.

**Complementary skills (do NOT duplicate):**
- `frontend-web3` → wallet connection, provider setup, on-chain reads
- `money-decimal-handling` → BigInt math, fee calculations, formatting rules
- `defi-security` → approval attack vectors, reentrancy, access control
- `error-handling-patterns` → viem `BaseError.walk()` typed errors
- `tanstack-query` → Wagmi v2 hooks underlying React Query coordination
- `game-result-verification` → on-chain verification after deposit completes

---

> **Lazy-load:** read `references/approval-alternatives.md` ONLY when evaluating Permit2 / EIP-2612 / ERC-7674 / EIP-7702 alternatives, designing batch flows (EIP-5792), auditing front-running, or re-evaluating after roadmap triggers (CCTP V3 on Ronin, Tanto Widget batch support).

---

## 1.1. Wagmi 3.x Breaking Changes (DO NOT UPGRADE YET)

Wagmi 3.7.4 dropped `Hooks.zone.useDepositStatus` — replaces with `useWaitForTransactionReceipt` for zone deposit tracking ([source: wagmi@3.7.4](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.4)). Since CryptoDuels uses `useDepositFlow` with imperative `publicClient.waitForTransactionReceipt` (not `useWaitForTransactionReceipt`), wagmi 3 migration path is: review all reactive `useWaitForTransactionReceipt` usages → ensure no use of `Hooks.zone.*` hooks remain.

Wagmi 3 also changes `useReadContract` return shape (consolidates `data`/`isLoading`). The `useDepositFlow` pattern of `data: currentAllowance` still works — Wagmi 3 maintains compat.

**Veredicto para CryptoDuels:** Project has `"wagmi": "^2"`. Tanto Widget v0.0.5+ still targets Wagmi v2. Do NOT migrate to wagmi 3 until tanto-widget releases a v3-compatible version. Version gate tracked via `rules.yaml` version constraint.

**Estado actual (2026-09-01):** El dist-tag `latest` de wagmi en npm es **3.7.7** (2026-08-27; patch que solo sube dependencias `@wagmi/core@3.6.5` + `@wagmi/connectors@8.2.0`; fuente: https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.7). La linea **v2 mas reciente sigue siendo 2.19.5** con peer `viem: 2.x` (fuente: https://registry.npmjs.org/wagmi), asi que el gate "no migrar a v3 hasta que tanto-widget soporte v3" **sigue vigente** y el pin `wagmi: ^2` de `apps/web/package.json` es correcto. Ademas, viem publico el prerelease **`3.0.0-next.10`** (dist-tag `next`; fuente: https://registry.npmjs.org/-/package/viem/dist-tags) — un major viem v3 esta en el horizonte pero aun **no es estable**; re-evaluar `useSimulateContract`/`parseEventLogs`/Token Actions cuando viem 3 llegue a `latest`.

---

## 1.2. viem 2.54+ Breaking: `tokens` Config Requirement

viem 2.54.0 changed ERC-20 token actions to resolve tokens from `Client.tokens[]` array instead of built-in chain config ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767). This is **relevant for `client.token.getBalance({ token: 'usdc' })` symbol resolution**, as it will fail without passing `tokens: [usdc]` to `createPublicClient`.

```typescript
import { createPublicClient, http } from "viem";
import { ronin } from "viem/chains";  // Ronin mainnet, chainId 2020
import { defineToken } from "viem/tokens";

const usdcRonin = defineToken({
  address: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
  decimals: 6,
  symbol: "USDC",
  name: "USD Coin",
  chainId: 2020,
});

const client = createPublicClient({
  chain: ronin,
  tokens: [usdcRonin],  // required for viem >= 2.54
  transport: http(),
});

// NOW WORKS:
const balance = await client.token.getBalance({ account, token: "usdc" });
// Returns: { amount: bigint; decimals: number; formatted: string }  (Amount object since 2.54)
```

**CryptoDuels impact:** The project's `useDepositFlow` (§2.2) uses `useReadContract` (Wagmi v2) with explicit `erc20Abi` and raw `USDC_ADDRESS` — this bypasses Token Actions entirely and is **NOT affected** by the `tokens[]` requirement. The `allowance` reads are always via `useReadContract({ address, abi, functionName: "allowance" })`, never `client.token.getAllowance()`.

However, any direct `client.token.getBalance({ account, token: "usdc" })` call (e.g. in a standalone balance query page) must either:
1. Pass `tokens: [usdc]` to the client, OR
2. Use `useReadContract`/`publicClient.read` with explicit `erc20Abi` (recommended for CryptoDuels)

**viem 2.54.0 also changed:**
- `client.token.getBalance()` / `client.token.getAllowance()` now return `Amount` objects `{ amount, decimals, formatted }` instead of `bigint` ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767)
- `viem/tokens` new entrypoint with curated `usdc`/`usdt`/`dai` definitions ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767)
- `defineToken()` helper for custom tokens ([source: viem@2.54.0](https://github.com/wevm/viem/releases/tag/viem%402.54.0) #4767)

**Note:** `viem/tempo` token actions also changed in 2.54.0, but Tempo is experimental and not used in production.

---

## 1.3. viem 2.55.x — Nuevas features relevantes

| viem ≥ | Feature | CryptoDuels relevance |
|--------|---------|----------------------|
| 2.55.0 | `depositNonce` + `depositReceiptVersion` en OP Stack transaction receipts ([PR #4817](https://github.com/wevm/viem/pull/4817)) | Util para cross-chain deposits via Ronin — verificar el nonce del deposito en receipt para deduplicacion |
| 2.55.1 | `blockHash` + `requireCanonical` en `verifySiweMessage` ([PR #4823](https://github.com/wevm/viem/pull/4823)) | Mejora SIWE verification security — no afecta approval flow directamente |
| 2.55.2 | Zone encryption-key y deposit-status waiting helpers ([PR #4828](https://github.com/wevm/viem/pull/4828)) | Tempo Zone experimental — sin impacto en approval flow actual |
| 2.55.5 | Batched concurrent multicall en aggregate call ([PR #4865](https://github.com/wevm/viem/pull/4865)) | Acelera queries multiples de balance en el futuro — no aplica a approve/deposit flow actual |
| 2.55.7 | Earn actions para Tempo ([PR #4881](https://github.com/wevm/viem/pull/4881)) | Tempo experimental — sin impacto |
| 2.55.8 | Removed `portalAddresses` de `viem/tempo` | Si se usa wagmi tempo experimental en futuro, verificar compatibilidad con viem ≥2.55.8 ([source: viem@2.55.8](https://github.com/wevm/viem/releases/tag/viem%402.55.8)) |
| 2.55.8 | Zone E metadata, added `separators` for Zone E ([PR #4891](https://github.com/wevm/viem/pull/4891)) | Tempo experimental — sin impacto |
| 2.55.10 | `Addresses.validatorV2` for Tempo Validator Config V2 ([PR #4873](https://github.com/wevm/viem/pull/4873)) | Tempo experimental — sin impacto |

| 2.55.13 | `withRetry` fix — no hang con expiring nonces, preserva nonce correcto ([PR #4967](https://github.com/wevm/viem/pull/4967), [PR #4980](https://github.com/wevm/viem/pull/4980)) | Impacto: operator wallet stability. Approval flows: no afecta directamente pero previene stuck txs en approve si nonce expira. |
| 2.55.14 | Various bugfixes (see release) | Patch — sin impacto en approval flows |
| 2.55.15 | Various bugfixes (see release) | Patch — sin impacto en approval flows |
| 2.55.16 | SIWE validation enforce RFC 3339 date-time strings ([PR #4990](https://github.com/wevm/viem/pull/4990)) | Impacto: SIWE nonce verificacion ahora exige formato RFC 3339 estricto. Si el worker envia dates no RFC 3339, `verifySiweMessage` fallará con error de formato. Verificar que backend SIWE use `new Date().toISOString()` para el `iat` claim del message. No afecta approval directamente, pero el workflow approve→deposit requiere SIWE autentico. |
| 2.55.17 | Isthmus upgrade — `getOperatorFee` del Gas Price Oracle mejora gas estimation precision ([PR #4290](https://github.com/wevm/viem/pull/4290)) | Impacto: EIP-1559 gas estimation mas precisa en OP Stack Ronin. `maxPriorityFeePerGas` floor de 20 gwei ahora calculado via `getOperatorFee` del GPO en vez de hardcode. **No cambia la API de `estimateGas` ni de `writeContractAsync`** — viem usa el nuevo GPO internamente. Los flows de approve/deposit ya se benefician de estimation mas precisa automaticamente. |
| 2.55.18 | Various bugfixes | Patch — sin impacto en approval flows |
| 2.55.19 | Morph Tachyon y YNX Testnet chain additions; multisig implementation update ([release](https://github.com/wevm/viem/releases/tag/viem%402.55.19)) | Patch — sin impacto en approval flows. Nuevas chains no relevantes para Ronin USDC workflow. |

**viem `2.56.1` es la ultima version estable** (dist-tag `latest`; fuente: https://registry.npmjs.org/-/package/viem/dist-tags). El proyecto declara `"viem": "^2.55.19"` en `apps/web/package.json` (verificado 2026-09-01), y como `^2.55.19` := `>=2.55.19 <3.0.0`, ese rango **ya resuelve a 2.56.0/2.56.1** en el proximo `pnpm update` sin tocar el manifiesto. El salto 2.55 → 2.56 trae breaking changes **solo en `viem/tempo`** (ver §1.3.2) que CryptoDuels no usa, asi que **no hay trabajo de migracion** para exact-approve: las firmas de `useSimulateContract`/`useWriteContract`/`useReadContract`, `erc20Abi` y `parseEventLogs` no cambian. Upgrade a ≥2.55.14 sigue siendo **seguro** para approval flows (withRetry, SIWE RFC 3339, Isthmus GPO son mejoras internas que solo refuerzan seguridad). **Gota a documentar:** viem viene rompiendo `viem/tempo` en *minors* (2.54, 2.55.8, 2.56.0) y un caret range auto-pullea la rotura — hoy es inerte porque nada importa `viem/tempo`; si alguna se adopta Tempo, fijar version exacta o `~2.56.1`. Recomendacion: mantener `^2.55.19` (cubre 2.56.x) y verificar con `pnpm why viem` tras el proximo bump de CI.

---

## 1.3.1. tanto-widget 0.0.6

Tanto Widget 0.0.6 release ([source: tanto-kit release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6)). **Single patch, backward compatible** — no breaking changes for approval flows that use tanto-widget `WalletButton` / `TantoWidget`. Proyecto tiene `^0.0.5`.

**CryptoDuels impact:** Actualizacion `^0.0.5` → `^0.0.6` es trivial — no modifica API de tanto-widget, no cambia `useAccount`/`useConnectors` de wagmi. Agregar al `package.json` en la proxima actualizacion de dependencias.

---

## 1.3.2. viem 2.56.x — Breaking SOLO en `viem/tempo` (sin impacto CryptoDuels)

viem **2.56.0** (2026-08-26) concentra todos sus cambios *Minor/Breaking* en el namespace experimental `viem/tempo` ([fuente: viem@2.56.0](https://github.com/wevm/viem/releases/tag/viem%402.56.0), PR [#5040](https://github.com/wevm/viem/pull/5040)):

| Breaking (`viem/tempo` solo) | Cambio | Impacto CryptoDuels |
|------------------------------|--------|---------------------|
| `Abis.abis` → `Abis.all` | renombrado del agregador de ABIs, ahora incluye Earn y Zone | Ninguno — Tempo no se usa |
| Exports de `viem/tempo/zones` movidos a `viem/tempo` | reubicacion del import (`zoneModerato` etc.) | Ninguno |
| Factorias curried de Zone network → definiciones built-in + `Zone.from` para cadenas custom | rediseño de la API de Zone | Ninguno |
| Registros de portal por-cadena → `Addresses.zonePortal(id)` determinista | resolucion de Zone Portal | Ninguno |

*Patch* de 2.56.0 (`zone.getPortalInfo`, `tempo.earn.bindEngine`, `Selectors`, explorer Berachain Bepolia) y **2.56.1** (2026-08-31; unico fix: declaration emit de cadenas Tempo inferidas, [#5052](https://github.com/wevm/viem/pull/5052); [fuente: viem@2.56.1](https://github.com/wevm/viem/releases/tag/viem%402.56.1)) tampoco tocan la API de contratos/ERC-20.

**Veredicto:** CryptoDuels **no importa `viem/tempo`** (ni Tempo Zone ni Earn), por lo que el salto 2.55 → 2.56 es **transparente para `useDepositFlow`, approve/deposit y `parseEventLogs`**. Confirmado contra la release notes: ninguna firma de `approve`/`allowance`/`balanceOf` ni `erc20Abi` cambia. Unica accion: si en el futuro se adopta Tempo, aplicar la gota del caret range de §1.3 (pin exacto/`~`).

---

## 1.4. USDC Constants (Ronin)

```typescript
// packages/shared/src/constants.ts
export const USDC_MAINNET = "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc" as const;
export const USDC_SAIGON  = "0x067FBFf8990c58Ab90BaE3c97241C5d736053F77" as const;
export const USDC_DECIMALS = 6;

// Use env var resolved at runtime — never hardcode per environment in component code
export const USDC_ADDRESS = process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`;
export const VAULT_ADDRESS = process.env.NEXT_PUBLIC_VAULT_ADDRESS as `0x${string}`;
```

**USDC on Ronin: CCIP Bridged — no EIP-2612 `permit()`, no EIP-3009, no Permit2. Classic `approve` + `transferFrom` only.** See `references/approval-alternatives.md` for full landscape.

When using viem 2.54+ and needing to resolve USDC by symbol (e.g. in a balance query page), either:
- Use `useReadContract` with explicit `erc20Abi` (CryptoDuels recommended pattern)
- Or pass `tokens: [defineToken({...})]` to the viem client

---

## 2.1. Exact Approval Rule

**ALWAYS exact amount. NEVER `MaxUint256`.**

```typescript
import { parseUnits } from "viem";

// CORRECT — exact amount only
const amount = parseUnits("10.00", 6); // 10_000_000n
approve(VAULT_ADDRESS, amount);         // only 10 USDC exposed

// WRONG — never do this
// Never hardcode or use MaxUint256 — entire wallet drained if vault is compromised
```

**Security rationale:** A compromised or upgraded contract can only drain the exact approved amount. The extra transaction per deposit is an intentional UX tradeoff for user safety. **Drainer attacks in 2022–2023 exploited dormant unlimited allowances — exact approval is the structural defense.**

---

## 2.2. Core Hook: `useDepositFlow`

Complete hook combining allowance check → approve (if needed) → deposit.

```typescript
// apps/web/src/wallet/useDepositFlow.ts
"use client";

import { useState, useCallback } from "react";
import {
  useWriteContract,
  useReadContract,
  useAccount,
  usePublicClient,
} from "wagmi";
import { parseUnits, erc20Abi, type Hash } from "viem";
import { vaultAbi } from "@/contracts/vault";
import { USDC_ADDRESS, VAULT_ADDRESS, USDC_DECIMALS } from "@/shared/constants";
import { parseWriteError } from "./parseWriteError";

export type DepositStep =
  | "idle"
  | "checking"
  | "approving"
  | "approve-confirming"
  | "depositing"
  | "deposit-confirming"
  | "done"
  | "error";

export interface DepositFlowState {
  step: DepositStep;
  error: string | null;
  approveTxHash: Hash | undefined;
  depositTxHash: Hash | undefined;
}

export function useDepositFlow() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [state, setState] = useState<DepositFlowState>({
    step: "idle",
    error: null,
    approveTxHash: undefined,
    depositTxHash: undefined,
  });

  // Current allowance (live read — auto-refreshes every 10s)
  // Uses useReadContract (Wagmi v2) with explicit erc20Abi — NOT affected
  // by viem 2.54+ tokens[] config requirement
  const { data: currentAllowance, refetch: refetchAllowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: "allowance",
    args: address ? [address, VAULT_ADDRESS] : undefined,
    query: {
      enabled: !!address,
      refetchInterval: 10_000,
    },
  });

  // USDC balance check (same pattern — explicit erc20Abi)
  const { data: usdcBalance } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address },
  });

  const deposit = useCallback(
    async (amountStr: string) => {
      if (!address || !publicClient) return;

      const amount = parseUnits(amountStr, USDC_DECIMALS);

      // Pre-flight: balance check
      if (usdcBalance !== undefined && amount > usdcBalance) {
        setState((s) => ({ ...s, step: "error", error: "Saldo USDC insuficiente" }));
        return;
      }

      setState((s) => ({ ...s, step: "checking", error: null }));

      try {
        // Re-fetch allowance right before acting (avoid stale cache)
        const { data: freshAllowance } = await refetchAllowance();
        const needsApprove = freshAllowance === undefined || freshAllowance < amount;

        if (needsApprove) {
          // Step 1: Approve exact amount
          setState((s) => ({ ...s, step: "approving" }));
          const approveTxHash = await writeContractAsync({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: "approve",
            args: [VAULT_ADDRESS, amount],
          });
          setState((s) => ({ ...s, step: "approve-confirming", approveTxHash }));
          await publicClient.waitForTransactionReceipt({ hash: approveTxHash });
        }

        // Step 2: Deposit
        setState((s) => ({ ...s, step: "depositing" }));
        const depositTxHash = await writeContractAsync({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: "deposit",
          args: [amount],
        });
        setState((s) => ({ ...s, step: "deposit-confirming", depositTxHash }));
        await publicClient.waitForTransactionReceipt({ hash: depositTxHash });

        setState((s) => ({ ...s, step: "done" }));
      } catch (err: unknown) {
        const msg = parseWriteError(err);
        setState((s) => ({ ...s, step: "error", error: msg }));
      }
    },
    [address, publicClient, usdcBalance, refetchAllowance, writeContractAsync]
  );

  const reset = useCallback(() => {
    setState({ step: "idle", error: null, approveTxHash: undefined, depositTxHash: undefined });
  }, []);

  return { ...state, deposit, reset, currentAllowance, usdcBalance };
}
```

---

## 2.3. Pre-Validation with `useSimulateContract` (Wagmi v2 canon)

**Simulate before writing** — catches reverts before the wallet popup, prevents wasted gas. Wagmi v2 replaced `usePrepareContractWrite` with `useSimulateContract`.

```typescript
import { useSimulateContract } from "wagmi";
import { useWriteContract } from "wagmi";
import { erc20Abi } from "viem";

// Standalone approve button pattern
const { data: sim, error: simError } = useSimulateContract({
  address: USDC_ADDRESS, abi: erc20Abi, functionName: "approve",
  args: [VAULT_ADDRESS, amount],
  query: { enabled: enabled && amount > 0n },
});
const { writeContract, isPending } = useWriteContract();
// button: disabled={!sim?.request || isPending}  onClick={() => writeContract(sim!.request)}
```

**Simulate vs direct `writeContractAsync`:**
- `useSimulateContract` + `useWriteContract`: standalone approve buttons — disable until valid.
- `writeContractAsync` (direct in §2.2): multi-step flows — `freshAllowance` + balance pre-flight already validate; simulate overhead unnecessary.

---

## 2.4. On-Chain Event Verification (viem `parseEventLogs`)

After each tx mines, **verify the outcome against events** — not just a successful receipt. `status: 'success'` only means the tx didn't revert; it doesn't confirm the contract recorded the right value. AGENTS.md explicitly requires: *"Verificar resultado de la tx vs evento on-chain"*.

**Two helpers, one per step:**

| Helper | Reads | Throws when |
|--------|-------|------------|
| `verifyApprovalEvent(publicClient, txHash, expectedAmount, owner)` | `Approval(owner, spender, value)` filtered by `owner` + `VAULT_ADDRESS` | Event missing OR `value !== expectedAmount` |
| `verifyDepositEvent(publicClient, txHash, expectedAmount, player)` | `Deposited(player, amount)` from vault ABI | Event missing OR `amount !== expectedAmount` |

Both use `parseEventLogs({ abi, eventName, logs, args: { ... } })` — type-safe, no manual topic decoding.

**Integration in `useDepositFlow` (§2.2):** after `waitForTransactionReceipt` resolves for each step, call the corresponding verify helper. If it throws, surface a specific error (`"La aprobacion no coincide con el monto solicitado"`) rather than marking the step as done.

Why verify events vs the receipt: a buggy contract could write the wrong amount without reverting. The event `value`/`amount` field is the **source of truth** of what the contract actually recorded — for a financial app, that's the only acceptable confirmation.

> **Ronin USDC event signature:** `Approval(indexed address owner, indexed address spender, uint256 value)` — standard ERC-20, no extensions.

Full code of both helpers (paste-ready): [`references/approval-alternatives.md`](references/approval-alternatives.md) §8.

---

## 2.5. Wagmi `useWaitForTransactionReceipt` — TanStack Query States

> Full hook pattern + state-to-UX mapping: `references/approval-alternatives.md` §7.

**Quick decision:** use **reactive** (`useWaitForTransactionReceipt`) for standalone flows (e.g., revoke), use **imperative** (`publicClient.waitForTransactionReceipt` in `useDepositFlow`) for sequential multi-step flows — keeps the state machine centralized.

| Wagmi state | `DepositStep` equivalent | UI label |
|-------------|--------------------------|----------|
| `isPending: true` after hash | `approve-confirming` / `deposit-confirming` | "Confirmando en blockchain..." |
| `isSuccess: true` | `done` | "Confirmado" |
| `isError: true` | `error` | "La transaccion falló" |

---

## 2.6. Using Client Token Balance (viem 2.54+ Compatibility)

When a standalone component needs `client.token.getBalance()` (e.g., a balance query utility), viem 2.54+ requires either:

**Option A: Pass the token via viem client config (recommended if using Token Actions)**
```typescript
import { createPublicClient, http } from "viem";
import { ronin } from "viem/chains";
import { defineToken } from "viem/tokens";

const usdcRonin = defineToken({
  address: "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc",
  decimals: 6,
  symbol: "USDC",
  name: "USD Coin",
  chainId: 2020,
});

const client = createPublicClient({
  chain: ronin,
  tokens: [usdcRonin],  // required for viem >= 2.54
  transport: http(),
});
```

**Option B: Use explicit read (recommended for CryptoDuels)**
```typescript
import { erc20Abi } from "viem";
const balance = await publicClient.read({
  address: USDC_ADDRESS,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [address],
});
// Returns bigint — NOT affected by viem 2.54 changes
```

When using `client.token.getBalance()` or `client.token.getAllowance()` after viem 2.54, the return type changed from `bigint` to `Amount`:
```typescript
// viem < 2.54: bigint
// viem >= 2.54: { amount: bigint; decimals: number; formatted: string }
const result = await client.token.getBalance({ account, token: "usdc" });
const rawBalance = result.amount;       // bigint
const decimals = result.decimals;        // number
const formatted = result.formatted;       // string
```

---

## 2.7. Cross-Section Quick Reference

| Section | What |
|---------|------|
| §1.1 | Wagmi 3.x breaking changes |
| §1.2 | viem 2.54+ `tokens[]` config requirement (breaking) |
| §1.3 | viem 2.55.x new features (2.55.0–2.55.19) |
| §1.3.1 | tanto-widget 0.0.6 update |
| §1.3.2 | viem 2.56.x breaking — scoped to `viem/tempo`, no CryptoDuels impact |
| §1.4 | USDC constants (Ronin) |
| §2.1 | Exact approval rule |
| §2.2 | Core `useDepositFlow` hook |
| §2.3 | `useSimulateContract` pre-validation |
| §2.4 | `parseEventLogs` on-chain verification |
| §2.5 | `useWaitForTransactionReceipt` reactive pattern |
| §2.6 | Client token balance (viem 2.54+ compatibility) |
| §3 | Error parser — `BaseError.walk()` |
| §4 | `DepositButton` UI |
| §5 | Allowance management & revocation |
| §6 | BigInt display & validation |
| §7 | Partial completion recovery |
| §8 | Security checklist |
| §9 | Common pitfalls |

---

## 3. Error Parser (viem typed errors)

```typescript
// apps/web/src/wallet/parseWriteError.ts
import { BaseError, ContractFunctionRevertedError } from "viem";

export function parseWriteError(err: unknown): string {
  // viem structured errors — preferred path (typed error names from ABI)
  if (err instanceof BaseError) {
    // User cancelled in wallet
    if (err.shortMessage?.includes("User rejected") || err.shortMessage?.includes("user rejected")) {
      return "Transaccion cancelada por el usuario";
    }
    // Contract revert with custom error name from ABI
    const revertError = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertError instanceof ContractFunctionRevertedError) {
      const errorName = revertError.data?.errorName ?? "Unknown";
      return `Contrato rechazo: ${errorName}`;
    }
    // Insufficient funds for gas
    if (err.shortMessage?.includes("insufficient funds")) {
      return "RON insuficiente para gas";
    }
    // Fallback to viem shortMessage
    return err.shortMessage ?? "Transaccion revertida";
  }
  // Legacy string-based fallback
  if (err instanceof Error) {
    if (err.message.includes("User rejected") || err.message.includes("user rejected")) {
      return "Transaccion cancelada por el usuario";
    }
    if (err.message.includes("reverted")) {
      const match = err.message.match(/reason:\s*(.+?)(?:\n|$)/);
      return match ? `Contrato rechazo: ${match[1]}` : "Transaccion revertida";
    }
  }
  return "Error desconocido. Intenta nuevamente.";
}
```

> See `error-handling-patterns` skill for the complete `BaseError.walk()` taxonomy across the app.

---

## 4. DepositButton — UI integration

The hook is the API; the button is the UI. Pattern: render `STEP_LABELS[step]`, disable on `BUSY_STEPS`, show `error` in `role="alert"`, reset on `done` or `error` click.

> Full production component (2-step progress badge, balance hint, accessible spinner, `onSuccess` callback): `references/approval-alternatives.md` §5.

---

## 5. Allowance Management & Revocation

```typescript
// Skip approve if allowance already covers the amount
const needsApprove = (currentAllowance ?? 0n) < parsedAmount;
// Re-fetch immediately before writeContractAsync — avoids stale cache race

// Revoke: approve 0 (post-deposit, logout, or long-idle periods)
await writeContractAsync({ address: USDC_ADDRESS, abi: erc20Abi,
  functionName: "approve", args: [VAULT_ADDRESS, 0n] });
```

**USDC on Ronin is OZ-based with `approve()` directly — no `increaseAllowance`/`decreaseAllowance`. Classic `approve` is safe: exact amount + Vault consumes the full allowance in one `transferFrom` → no partial-consumption window.**

**When to surface "Revoke approval" UX:** After long-idle periods, on logout, or in wallet settings. Even exact approvals leave residual allowance if a deposit fails between approve and deposit.

> Front-running mitigation (approve-to-zero-then-set) and standing-approvals threat model: see `references/approval-alternatives.md` §2.

---

## 6. BigInt Display & Validation

```typescript
// Input → BigInt (always from raw string — NEVER from float intermediary)
const amount = parseUnits("10.50", 6);  // 10_500_000n
// Display only (NEVER pass to contract)
const display = formatUnits(amount, 6); // "10.5"
// Validate input: max 6 decimal places, positive
const ok = /^\d+(\.\d{0,6})?$/.test(value) && parseFloat(value) > 0;
```

> Full BigInt math, JSON serialization (`bigint.toString()`), edge cases: `money-decimal-handling` skill.

---

## 7. Partial Completion Recovery

If the user closes the tab after approve but before deposit: on mount, `useDepositFlow`'s `freshAllowance >= amount` check detects the existing allowance and skips the approve step — the session resumes at step 2 with zero extra gas. No additional code needed beyond `useReadContract({ functionName: "allowance" })` at mount + the existing guard in `useDepositFlow`.

---

## 8. Security Checklist

- [ ] Approval amount is ALWAYS `parseUnits(userAmount, 6)` — never `MaxUint256`
- [ ] Balance checked BEFORE calling `approve` — avoid wasted gas on doomed tx
- [ ] `refetchAllowance()` called immediately before `writeContractAsync` — stale cache guard
- [ ] User rejection (`User rejected`) caught and shown as friendly message, not error toast
- [ ] Deposit tx hash stored — allow user to look up on Ronin explorer on failure
- [ ] No approval amount stored in component state — always read from chain
- [ ] `revokeApproval()` available as optional security action post-deposit
- [ ] Input validated for max 6 decimal places before `parseUnits`
- [ ] NEVER `JSON.stringify(bigint)` — convert to string first: `balance.toString()`
- [ ] viem `BaseError.walk()` used for typed contract revert errors (NOT string matching)
- [ ] **On-chain event verified**: `Approval(owner, spender, value)` parsed and `value` checked against requested amount (§2.4)
- [ ] **Deposit event verified**: `Deposited(player, amount)` parsed and `amount` checked — not just receipt status

---

## 9. Common Pitfalls

| Pitfall | Correct Pattern |
|---------|-----------------|
| `approve(vault, MaxUint256)` | `approve(vault, parseUnits(amount, 6))` — exact only |
| `parseUnits(String(floatVar), 6)` | `parseUnits(inputString, 6)` — no float intermediary |
| Reading allowance from stale hook | `refetchAllowance()` right before `writeContractAsync` |
| `formatUnits` for contract args | `formatUnits` is display-only; pass `bigint` to contracts |
| One global loading state | Use `DepositStep` enum — shows which step is pending |
| Re-approving if allowance is enough | `freshAllowance >= amount` → skip approve step |
| Skipping `useSimulateContract` (standalone) | Simulate first to catch reverts before wallet popup |
| Using deprecated `usePrepareContractWrite` | Replaced by `useSimulateContract` in Wagmi v2 |
| String-matching errors only | Use viem `BaseError` + `ContractFunctionRevertedError` for typed errors |
| Calling `permit()` / Permit2 / EIP-3009 on Ronin USDC | CCIP Bridged supports none — classic `approve` only |
| Assuming EIP-5792 batch works | Tanto Widget / Ronin Wallet do not support batch — fall back to 2-step |
| Using `safeApprove` on new contracts | OZ v5 deprecated `safeApprove` — use `safeIncreaseAllowance`/`safeDecreaseAllowance` |
| Trusting `receipt.status === 'success'` as final proof | Parse `Approval` / `Deposited` events with `parseEventLogs` — verify emitted values (§2.4) |
| Manual topic decoding for events | Use `parseEventLogs({ abi, eventName, logs })` — type-safe, ABI-driven |
| Using `increaseAllowance` on Ronin USDC | CCIP Bridged USDC has no `increaseAllowance` — use plain `approve(spender, amount)` |
| Using `client.token.getBalance({ token: "usdc" })` without `tokens[]` config | viem 2.54+ requires `tokens: [defineToken({...})]` on the client, or use `read`/`useReadContract` explicitly (§2.6) |
| Assuming `client.token.getBalance()` returns `bigint` | viem 2.54+ returns `Amount` object `{ amount, decimals, formatted }` for Token Actions (§2.6) |
| Assuming a viem *minor* never breaks (`^2.55.19` auto-pulls 2.56.x) | viem breaks `viem/tempo` in minors (2.56.0). Inerte para CryptoDuels (Tempo no usado); si se adopta, fijar version exacta o `~2.56.1` (§1.3.2) |

---

## 10. Related Patterns

| Topic | Where |
|-------|-------|
| Wallet connection, provider setup | `frontend-web3` skill §1–2 |
| BigInt fee math, tier amounts | `money-decimal-handling` skill |
| Approval attack vectors, reentrancy | `defi-security` skill |
| viem `BaseError.walk()` taxonomy | `error-handling-patterns` skill |
| Wagmi v2 + TanStack Query coordination | `tanstack-query` skill |
| Verify deposit via `Deposited` event | `game-result-verification` skill |
| Post-deposit WS flow (matchmaking) | `websocket-client-react` skill |
| Withdraw flow (no approval needed) | `frontend-web3` skill §4 |
| **Permit2 / ERC-7674 / EIP-5792 / front-running** | `references/approval-alternatives.md` |

(End of file)