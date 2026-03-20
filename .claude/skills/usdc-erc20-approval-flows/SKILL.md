---
name: usdc-erc20-approval-flows
description: ERC-20 USDC approval patterns for CryptoDuels — exact approval (NEVER unlimited), 2-step approve+deposit flow, allowance checks (skip if sufficient), approval revocation post-deposit, EIP-2612 permit evaluation (CCIP Bridged Ronin USDC does NOT support permit — fallback to classic approve), full UI state machine (idle→approving→approved→depositing→done), error handling (rejection, revert, insufficient balance), BigInt/parseUnits/formatUnits patterns, and Wagmi v2 hook composition.
trigger: "cuando trabajes con aprobación USDC, deposit flow, allowance, approve+transferFrom, o ERC-20 en frontend"
scope: frontend
auto_invoke:
  - "implementar approve USDC"
  - "deposit flow con ERC-20 approval"
  - "manejar allowance antes de deposit"
  - "approve + deposit en 2 pasos"
  - "verificar allowance on-chain"
  - "revocar aprobación USDC"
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

## 4. Error Parser

```typescript
// apps/web/src/wallet/parseWriteError.ts
export function parseWriteError(err: unknown): string {
  if (err instanceof Error) {
    // User cancelled in wallet
    if (err.message.includes("User rejected") || err.message.includes("user rejected")) {
      return "Transacción cancelada por el usuario";
    }
    // Contract revert with reason
    if (err.message.includes("reverted")) {
      const match = err.message.match(/reason:\s*(.+?)(?:\n|$)/);
      return match ? `Contrato rechazó: ${match[1]}` : "Transacción revertida";
    }
    // Insufficient funds for gas
    if (err.message.includes("insufficient funds")) {
      return "RON insuficiente para gas";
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

## 7. EIP-2612 Permit Evaluation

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
