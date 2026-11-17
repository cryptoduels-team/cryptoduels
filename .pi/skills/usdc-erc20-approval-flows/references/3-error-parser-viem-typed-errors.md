# usdc-erc20-approval-flows — material de referencia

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
| Assuming a viem *minor* never breaks | viem rompe `viem/tempo` en minors (2.54, 2.55.8, 2.56.0). Inerte para CryptoDuels (Tempo no usado); el pin exacto `2.57.16` ya lo impide — no cambiarlo a caret ni a `~` (§1.3.2) |
| Pasar `signal` a `waitForTransactionReceipt` en el pin actual | `signal` llega en viem 2.57.18, el repo fija 2.57.16 — type-check falla. Subir a 2.58.0 primero (§1.5.6) |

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
