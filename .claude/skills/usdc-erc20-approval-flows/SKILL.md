---
name: usdc-erc20-approval-flows
description: ERC-20 USDC approval patterns for CryptoDuels — exact approval (NEVER unlimited), 2-step approve+deposit flow with useSimulateContract pre-validation, allowance checks (skip if sufficient), approval revocation post-deposit, front-running mitigation (approve-to-zero-then-set), EIP-2612/Permit2/ERC-7674 permit landscape (CCIP Bridged Ronin USDC does NOT support permit — fallback to classic approve), full UI state machine (idle→approving→approved→depositing→done), error handling (rejection, ContractFunctionRevertedError, insufficient balance), BigInt/parseUnits/formatUnits patterns, Wagmi v2 hook composition, and useWriteContracts batch experimental.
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

## Context Economy

> **Lazy-load rule**: This skill is self-contained. No sub-files to load.

# USDC ERC-20 Approval Flows — CryptoDuels

Exact approval, 2-step deposit UX, allowance management, permit evaluation, error handling. Wagmi v2 + viem on Ronin.

**Complementary skills (do NOT duplicate):**
- `frontend-web3` → wallet connection, provider setup, on-chain reads
- `money-decimal-handling` → BigInt math, fee calculations, formatting rules
- `defi-security` → approval attack vectors, reentrancy, access control
- `game-result-verification` → on-chain verification after deposit completes
- `websocket-client-react` → WS integration triggered post-deposit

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

**USDC on Ronin is CCIP Bridged (Circle's cross-chain bridged token). It does NOT implement EIP-2612 `permit()`. Always fall back to classic `approve` + `transferFrom`.**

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

**Security rationale:** A compromised or upgraded contract can only drain the exact approved amount. The extra transaction per deposit is an intentional UX tradeoff for user safety.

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
  useWaitForTransactionReceipt,
  useAccount,
  usePublicClient,
} from "wagmi";
import { parseUnits, erc20Abi, type Hash } from "viem";
import { vaultAbi } from "@/contracts/vault";
import { USDC_ADDRESS, VAULT_ADDRESS, USDC_DECIMALS } from "@/shared/constants";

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

## 3.1. Pre-Validation with useSimulateContract (Wagmi v2 Best Practice)

**Simulate before writing** to prevent failed transactions and wasted gas. Wagmi v2 replaced `usePrepareContractWrite` with `useSimulateContract`.

```typescript
// apps/web/src/wallet/useApproveSimulated.ts
"use client";

import { useSimulateContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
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
- `writeContractAsync` (direct): Best for multi-step flows like `useDepositFlow` (section 3) where you control the sequence imperatively.

---

## 4. Error Parser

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

---

## 5. DepositButton Component

```tsx
// apps/web/src/wallet/DepositButton.tsx
"use client";

import { useState } from "react";
import { formatUnits } from "viem";
import { useDepositFlow, type DepositStep } from "./useDepositFlow";
import { USDC_DECIMALS } from "@/shared/constants";

const STEP_LABELS: Record<DepositStep, string> = {
  idle:                "Depositar USDC",
  checking:            "Verificando allowance...",
  approving:           "Confirma aprobación en wallet...",
  "approve-confirming":"Confirmando aprobación...",
  depositing:          "Confirma depósito en wallet...",
  "deposit-confirming":"Confirmando depósito...",
  done:                "Depositado",
  error:               "Reintentar",
};

const BUSY_STEPS: DepositStep[] = [
  "checking",
  "approving",
  "approve-confirming",
  "depositing",
  "deposit-confirming",
];

interface DepositButtonProps {
  amount: string; // Human-readable, e.g. "10.00"
  onSuccess?: () => void;
}

export function DepositButton({ amount, onSuccess }: DepositButtonProps) {
  const { step, error, deposit, reset, usdcBalance } = useDepositFlow();
  const isBusy = BUSY_STEPS.includes(step);
  const isApproveStep = step === "approving" || step === "approve-confirming";
  const isDepositStep = step === "depositing" || step === "deposit-confirming";

  const handleClick = async () => {
    if (step === "done") { reset(); return; }
    if (step === "error") { reset(); return; }
    await deposit(amount);
    if (step === "done") onSuccess?.();
  };

  return (
    <div className="flex flex-col gap-2">
      {/* 2-step progress indicator */}
      {isBusy && (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <StepBadge active={isApproveStep} done={isDepositStep || step === "done"} label="1. Aprobar" />
          <span className="text-xs">→</span>
          <StepBadge active={isDepositStep} done={step === "done"} label="2. Depositar" />
        </div>
      )}

      <button
        onClick={handleClick}
        disabled={isBusy || !amount}
        aria-busy={isBusy}
        aria-label={STEP_LABELS[step]}
        className="btn-primary w-full"
      >
        {isBusy && <Spinner className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
        {STEP_LABELS[step]}
      </button>

      {/* Balance hint */}
      {usdcBalance !== undefined && (
        <p className="text-xs text-muted-foreground text-right">
          Balance: {formatUnits(usdcBalance, USDC_DECIMALS)} USDC
        </p>
      )}

      {/* Error */}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function StepBadge({ active, done, label }: { active: boolean; done: boolean; label: string }) {
  const cls = done
    ? "text-green-500 font-medium"
    : active
    ? "text-primary font-medium"
    : "text-muted-foreground";
  return <span className={cls}>{done ? "✓ " : ""}{label}</span>;
}

function Spinner({ className, ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" {...props}>
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  );
}
```

---

## 6. Allowance Management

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

---

## 7. Approval Landscape: Permit, Permit2, ERC-7674

**CryptoDuels uses classic `approve` + `transferFrom`. Here is why, and when alternatives apply.**

### 7a. EIP-2612 Permit (gasless off-chain approval)

```typescript
// Ronin CCIP Bridged USDC does NOT implement permit() — confirmed by ABI inspection.
// Do NOT call permit() on Ronin USDC — it will revert.
//
// How to check permit support at runtime (for future-proofing):
import { erc20PermitAbi } from "viem";

async function supportsPermit(tokenAddress: `0x${string}`): Promise<boolean> {
  try {
    await publicClient.readContract({
      address: tokenAddress,
      abi: erc20PermitAbi,
      functionName: "DOMAIN_SEPARATOR",
    });
    return true;
  } catch {
    return false; // Function not present → no permit support
  }
}

// Result for Ronin USDC (both mainnet and Saigon): false
// Fallback: always use classic approve → deposit flow
```

**Note:** Native USDC on Ethereum/Arbitrum/Base supports both EIP-2612 permit AND EIP-3009 `transferWithAuthorization`. CCIP Bridged USDC (Ronin) supports neither. If Ronin gets native USDC via CCTP in the future, re-evaluate.

### 7b. Uniswap Permit2 (universal signature-based approvals)

Permit2 is a standalone contract that wraps any ERC-20 with off-chain signature approvals:
1. One-time `approve(PERMIT2_CONTRACT, MaxUint256)` to the Permit2 contract
2. Then sign off-chain EIP-712 messages for granular, time-limited sub-approvals per dApp

**CryptoDuels does NOT use Permit2 because:**
- Permit2 is not deployed on Ronin (no canonical address)
- Requires trusting the Permit2 contract with unlimited approval (shifts risk, does not remove it)
- CryptoDuels deposits are infrequent (not DEX-style high-frequency swaps)
- Extra contract dependency for marginal UX gain

**If Permit2 were on Ronin:** Still prefer exact approval for CryptoDuels. Permit2 is best for DEX aggregators with many token pairs.

### 7c. ERC-7674 Transient Approvals (future — draft status)

ERC-7674 proposes `temporaryApprove(spender, value)` using EIP-1153 transient storage. The allowance exists only for the current transaction and auto-clears after.

**Status (April 2026):** Draft. Not finalized. Not implemented by any major token. Cannot be used by EOAs (requires batched calls within a single tx, e.g., EIP-4337 smart account).

**CryptoDuels impact:** None for MVP. Monitor for post-EIP-7702 account abstraction integration.

### 7d. Decision Matrix

| Method | Ronin USDC | UX | Security | CryptoDuels? |
|--------|-----------|-----|----------|-------------|
| Classic `approve` (exact) | Yes | 2 tx | Exact exposure | **YES** |
| EIP-2612 `permit` | No | 1 tx | Expiry-based | No (not supported) |
| Permit2 | No (not deployed) | 1 tx + sign | Granular | No |
| ERC-7674 transient | No (draft) | 1 tx | Zero residual | No (future) |
| `transferWithAuthorization` (EIP-3009) | No | 1 tx | One-time | No (not supported) |

---

## 8. BigInt Display Rules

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

---

## 9. Partial Completion Recovery

When the user approves but the deposit tx fails (or they close the tab between steps):

```typescript
// On mount / wallet connect: check if there's a pending allowance
// If currentAllowance >= requiredAmount, skip the approve step

function useHasPendingApproval(requiredAmount: bigint): boolean {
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
// Start deposit flow from step 2 directly
```

---

## 10. Security Checklist

- [ ] Approval amount is ALWAYS `parseUnits(userAmount, 6)` — never `MaxUint256`
- [ ] Balance checked BEFORE calling `approve` — avoid wasted gas on doomed tx
- [ ] `refetchAllowance()` called immediately before `writeContractAsync` — stale cache guard
- [ ] User rejection (`User rejected`) caught and shown as friendly message, not error toast
- [ ] Deposit tx hash stored — allow user to look up on Ronin explorer on failure
- [ ] No approval amount stored in component state — always read from chain
- [ ] `revokeApproval()` available as optional security action post-deposit
- [ ] Input validated for max 6 decimal places before `parseUnits`
- [ ] NEVER `JSON.stringify(bigint)` — convert to string first: `balance.toString()`

---

## 11. Common Pitfalls

| Pitfall | Correct Pattern |
|---------|-----------------|
| `approve(vault, MaxUint256)` | `approve(vault, parseUnits(amount, 6))` |
| `parseUnits(String(floatVar), 6)` | `parseUnits(inputString, 6)` — no float intermediary |
| Reading allowance from stale hook | `refetchAllowance()` right before `writeContractAsync` |
| Using `permit()` on Ronin USDC | Ronin USDC is CCIP Bridged — no permit, use classic approve |
| `formatUnits` for contract args | `formatUnits` is display-only; pass `bigint` to contracts |
| Single-step error handling | Distinguish: user rejection vs revert vs gas failure |
| Skipping balance pre-check | Check `balanceOf` BEFORE `approve` to avoid wasted gas |
| One global loading state | Use `DepositStep` enum — shows which step is pending |
| Re-approving if allowance is enough | `freshAllowance >= amount` → skip approve step |
| Unlimited approval "for better UX" | NEVER — exact approval is a CryptoDuels security invariant |
| Skipping `useSimulateContract` | Simulate first to catch reverts before wallet popup |
| Using deprecated `usePrepareContractWrite` | Replaced by `useSimulateContract` in Wagmi v2 |
| String-matching errors only | Use viem `BaseError` + `ContractFunctionRevertedError` for typed errors |
| Calling `permit()` on Ronin USDC | CCIP Bridged: no permit, no EIP-3009. Classic approve only |
| Using Permit2 without checking deployment | Permit2 not deployed on Ronin — will revert |

---

## 12. Related Patterns

| Topic | Where |
|-------|-------|
| Wallet connection, provider setup | `frontend-web3` skill §1–2 |
| BigInt fee math, tier amounts | `money-decimal-handling` skill |
| Approval attack vectors, reentrancy | `defi-security` skill |
| Verify deposit via `Deposited` event | `game-result-verification` skill |
| Post-deposit WS flow (matchmaking) | `websocket-client-react` skill |
| Withdraw flow (no approval needed) | `frontend-web3` skill §4 |

---

## 13. Approval Front-Running Mitigation

The classic ERC-20 `approve` has a known front-running vector: if you change an approval from N to M, a spender can front-run the second `approve` and spend both N and M.

**CryptoDuels mitigation:** Since we use exact approval per deposit and the Vault contract only calls `transferFrom` once per deposit, this attack is impractical in our flow. However, for defense-in-depth:

```typescript
// Approve-to-zero-then-set pattern (when changing an existing non-zero allowance)
// Step 1: Set allowance to 0 first
// Step 2: Set new allowance
// CryptoDuels does NOT need this — our Vault consumes the full allowance in one transferFrom.
// Document here for awareness; use ONLY if building a flow where partial consumption is possible.

async function safeApprove(amount: bigint) {
  const currentAllowance = await publicClient.readContract({
    address: USDC_ADDRESS, abi: erc20Abi, functionName: "allowance",
    args: [userAddress, VAULT_ADDRESS],
  });

  if (currentAllowance > 0n && currentAllowance !== amount) {
    // Reset to zero first to prevent front-running
    await walletClient.writeContract({
      address: USDC_ADDRESS, abi: erc20Abi, functionName: "approve",
      args: [VAULT_ADDRESS, 0n],
    });
  }

  await walletClient.writeContract({
    address: USDC_ADDRESS, abi: erc20Abi, functionName: "approve",
    args: [VAULT_ADDRESS, amount],
  });
}
```

**Why CryptoDuels skips this:** Our `useDepositFlow` checks `freshAllowance >= amount` and only approves if insufficient. The Vault's `deposit()` calls `transferFrom` for the exact amount, consuming the entire allowance. No partial spending window exists.

---

## 14. Batch Approve + Deposit (Experimental)

Wagmi v2 exposes `useWriteContracts` (from `wagmi/experimental`) for wallets supporting EIP-5792 batch transactions. This combines approve + deposit into a single user action.

```typescript
// apps/web/src/wallet/useBatchDeposit.ts (experimental — requires wallet support)
"use client";

import { useWriteContracts } from "wagmi/experimental";
import { erc20Abi, parseUnits } from "viem";
import { vaultAbi } from "@/contracts/vault";
import { USDC_ADDRESS, VAULT_ADDRESS, USDC_DECIMALS } from "@/shared/constants";

export function useBatchDeposit() {
  const { writeContracts, isPending } = useWriteContracts();

  const depositBatch = (amountStr: string) => {
    const amount = parseUnits(amountStr, USDC_DECIMALS);
    writeContracts({
      contracts: [
        {
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: "approve",
          args: [VAULT_ADDRESS, amount],
        },
        {
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: "deposit",
          args: [amount],
        },
      ],
    });
  };

  return { depositBatch, isPending };
}

// NOTE: Not all wallets support EIP-5792. Ronin Wallet / Tanto Widget
// likely does NOT support batch calls yet. Use as progressive enhancement:
// if (walletSupportsBatch) useBatchDeposit() else useDepositFlow()
```

**Status:** Experimental. Ronin Wallet does not support EIP-5792 as of April 2026. Implement as progressive enhancement only — always fall back to the 2-step flow.
