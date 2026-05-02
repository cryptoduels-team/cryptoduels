---
name: usdc-erc20-approval-flows
description: ERC-20 USDC approval patterns for CryptoDuels — exact approval (NEVER unlimited), 2-step approve+deposit flow with useSimulateContract pre-validation, allowance checks (skip if sufficient), revocation, BigInt/parseUnits, Wagmi v2 + viem BaseError. CCIP Bridged Ronin USDC has no permit/Permit2/EIP-3009 — classic approve only. See references/approval-alternatives.md for Permit/Permit2/ERC-7674/EIP-7702/EIP-5792, front-running mitigation, roadmap.
trigger: "cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend"
scope: frontend
auto_invoke:
  - "implementar approve USDC"
  - "deposit flow con ERC-20 approval"
  - "manejar allowance antes de deposit"
  - "approve + deposit en 2 pasos"
  - "verificar allowance on-chain"
  - "revocar aprobación USDC"
  - "simular approve antes de enviar"
  - "useSimulateContract ERC-20"
  - "front-running approval mitigation"
  - "batch approve + deposit"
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

> Verificado: 2026-05-01 (Wagmi v2.x, viem 2.47.5 — `useSimulateContract` + `useWriteContract` siguen como patrón canónico; CCIP Bridged USDC en Ronin sin cambios)

# USDC ERC-20 Approval Flows — CryptoDuels

Exact approval, 2-step deposit UX, allowance management, error handling. Wagmi v2 + viem on Ronin. Núcleo aquí; alternativas (Permit2/ERC-7674/batch) en `references/approval-alternatives.md`.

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

## 1. USDC Constants (Ronin)

```typescript
// packages/shared/src/constants.ts
export const USDC_MAINNET = "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc" as const;
export const USDC_SAIGON  = "0x067FBFf8990c58Ab90BaE3c97241C5d736053F77" as const;
export const USDC_DECIMALS = 6;

// Use env var resolved at runtime — never hardcode per environment in component code
export const USDC_ADDRESS = process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`;
export const VAULT_ADDRESS = process.env.NEXT_PUBLIC_VAULT_ADDRESS as `0x${string}`;
```

**USDC on Ronin is CCIP Bridged (Chainlink CCT standard, NOT native Circle FiatToken). It does NOT implement EIP-2612 `permit()`, EIP-3009 `transferWithAuthorization`, or have a Permit2 deployment. Always fall back to classic `approve` + `transferFrom`.** See `references/approval-alternatives.md` §1 for full landscape and re-evaluation triggers.

---

## 2. Exact Approval Rule

**ALWAYS exact amount. NEVER `MaxUint256`.**

```typescript
import { parseUnits, MaxUint256 } from "viem";

// CORRECT — exact amount only
const amount = parseUnits("10.00", 6); // 10_000_000n
approve(VAULT_ADDRESS, amount);        // only 10 USDC exposed

// WRONG — never do this
approve(VAULT_ADDRESS, MaxUint256);    // entire wallet drained if vault is compromised
```

**Security rationale:** A compromised or upgraded contract can only drain the exact approved amount. The extra transaction per deposit is an intentional UX tradeoff for user safety. **Drainer attacks in 2022–2023 exploited dormant unlimited allowances — exact approval is the structural defense.**

---

## 3. Core Hook: `useDepositFlow`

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

  // USDC balance check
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

## 3.1. Pre-Validation with `useSimulateContract` (Wagmi v2 canon)

**Simulate before writing** to prevent failed transactions and wasted gas. Wagmi v2 replaced `usePrepareContractWrite` with `useSimulateContract`.

```typescript
// apps/web/src/wallet/useApproveSimulated.ts
"use client";

import { useSimulateContract, useWriteContract } from "wagmi";
import { erc20Abi, parseUnits } from "viem";
import { USDC_ADDRESS, VAULT_ADDRESS, USDC_DECIMALS } from "@/shared/constants";

/**
 * Simulated approve — catches reverts BEFORE the wallet popup.
 * Use when you want the button to be disabled until the tx is guaranteed valid.
 */
export function useApproveSimulated(amountStr: string, enabled: boolean) {
  const amount = amountStr ? parseUnits(amountStr, USDC_DECIMALS) : 0n;

  const { data: simulateData, error: simulateError, isLoading: isSimulating } = useSimulateContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: "approve",
    args: [VAULT_ADDRESS, amount],
    query: { enabled: enabled && amount > 0n },
  });

  const { writeContract, isPending } = useWriteContract();
  const approve = () => {
    if (simulateData?.request) writeContract(simulateData.request);
  };

  return {
    approve,
    canApprove: !!simulateData?.request && !isSimulating,
    isPending,
    simulateError,
  };
}

// Usage in component:
// <button disabled={!canApprove || isPending} onClick={approve}>
//   {isPending ? "Confirmando..." : "Aprobar USDC"}
// </button>
```

**When to use simulate vs direct writeContractAsync:**
- `useSimulateContract` + `useWriteContract`: Best for standalone approve buttons — disables button until valid.
- `writeContractAsync` (direct): Best for multi-step flows like `useDepositFlow` (§3) where you control the sequence imperatively. Simulation overhead is unnecessary because `freshAllowance` re-check + balance pre-flight already validate.

---

## 4. Error Parser (viem typed errors)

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

## 5. DepositButton — UI integration

The hook is the API; the button is the UI. Minimal binding:

```tsx
// apps/web/src/wallet/DepositButton.tsx
"use client";
import { useDepositFlow, type DepositStep } from "./useDepositFlow";

const STEP_LABELS: Record<DepositStep, string> = {
  idle: "Depositar USDC",
  checking: "Verificando allowance...",
  approving: "Confirma aprobación en wallet...",
  "approve-confirming": "Confirmando aprobación...",
  depositing: "Confirma depósito en wallet...",
  "deposit-confirming": "Confirmando depósito...",
  done: "Depositado",
  error: "Reintentar",
};
const BUSY: DepositStep[] = ["checking", "approving", "approve-confirming", "depositing", "deposit-confirming"];

export function DepositButton({ amount }: { amount: string }) {
  const { step, error, deposit, reset } = useDepositFlow();
  const isBusy = BUSY.includes(step);
  const onClick = async () => {
    if (step === "done" || step === "error") { reset(); return; }
    await deposit(amount);
  };
  return (
    <>
      <button onClick={onClick} disabled={isBusy || !amount} aria-busy={isBusy} aria-label={STEP_LABELS[step]}>
        {STEP_LABELS[step]}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
```

> Full component (2-step progress badge, balance hint, accessible spinner, success callback): `references/approval-alternatives.md` §6.

---

## 6. Allowance Management & Revocation

```typescript
// Check before initiating — skip approve if allowance is sufficient
const needsApprove = (currentAllowance ?? 0n) < parsedAmount;

// Race condition note: allowance may change between check and tx if another tab
// or session approved/spent. Re-fetch immediately before writeContractAsync (done
// in useDepositFlow above via refetchAllowance()).

// After deposit completes — optional revocation (approve 0)
async function revokeApproval() {
  await writeContractAsync({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: "approve",
    args: [VAULT_ADDRESS, 0n],
  });
}
```

**When to surface "Revoke approval" UX:** After long-idle periods, on logout, or in wallet settings. Even exact approvals leave residual allowance if a deposit fails between approve and deposit.

> Front-running mitigation (approve-to-zero-then-set) and standing-approvals threat model: see `references/approval-alternatives.md` §2.

---

## 7. BigInt Display & Validation

```typescript
import { formatUnits, parseUnits } from "viem";

// Input → BigInt (for contract calls)
const raw: bigint = parseUnits("10.50", 6); // 10_500_000n

// BigInt → Display string (ONLY for UI rendering)
const display = formatUnits(raw, 6);         // "10.5"
const formatted = Number(display).toFixed(2); // "10.50" — max 2 decimals for money

// Input validation: max 6 decimal places
function validateUsdcInput(value: string): boolean {
  if (!/^\d+(\.\d{0,6})?$/.test(value)) return false;
  const n = parseFloat(value);
  return n > 0 && isFinite(n);
}

// NEVER use floating point for amounts in contract calls
// NEVER: parseUnits(String(someFloat), 6) — floating point drift
// ALWAYS: work with the raw string input from the user
```

> Full BigInt math, USDC decimal handling, JSON serialization rules: `money-decimal-handling` skill.

---

## 8. Partial Completion Recovery

When the user approves but the deposit tx fails (or they close the tab between steps):

```typescript
// On mount / wallet connect: check if there's a pending allowance
function useHasPendingApproval(requiredAmount: bigint, address?: `0x${string}`): boolean {
  const { data: allowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: "allowance",
    args: address ? [address, VAULT_ADDRESS] : undefined,
    query: { enabled: !!address },
  });
  return (allowance ?? 0n) >= requiredAmount;
}

// In UI: if hasPendingApproval, show "Aprobación pendiente — continuar depósito"
// Start deposit flow from step 2 directly (skip approve)
```

This is the user-visible payoff of `useDepositFlow`'s `freshAllowance >= amount` check: a recovered session resumes at step 2 with zero extra gas.

---

## 9. Security Checklist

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

---

## 10. Common Pitfalls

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

---

## 11. Related Patterns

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
