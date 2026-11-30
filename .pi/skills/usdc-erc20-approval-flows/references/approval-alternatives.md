# Approval Alternatives & Advanced Patterns

> Lazy-load: only read this when evaluating alternatives to classic `approve`, designing batch flows, or assessing front-running risks beyond the CryptoDuels base flow.

> Verified: 2026-11-24 (claims CCIP/permit/EIP-3009 sin cambio: docs.circle.com no resolvió DNS en la última verificación — regla vigente sin evidencia contraria). CCIP Bridged USDC on Ronin has no `permit()`, no EIP-3009, no Permit2 deployment; EIP-2612 y EIP-3009 siguen sin estado Final (https://eips.ethereum.org/all). **EIP-5792 alcanzo estado Final** (https://eips.ethereum.org/EIPS/eip-5792), lo que NO cambia el soporte de wallets: Ronin Wallet/Tanto siguen sin anunciar `atomicBatch`, asi que la via por defecto sigue siendo el approve exacto de 2 pasos. Version pin, breaking changes y bump recomendado: `SKILL.md` (verificado 2026-11-24) — viem dist-tag `latest` = 2.58.4 (https://github.com/wevm/viem/releases), `next` = 3.0.0-next.15 (https://registry.npmjs.org/viem), **repo fija `"viem": "2.57.16"` EXACTO sin caret** en los cinco `package.json`, bump manual. All viem imports in the codebase use `from "viem"` directly — no `viem/contract`, `viem/abi`, `viem/wallet`, `viem/public` entrypoints found.

---

## 1. Approval Landscape: Permit, Permit2, ERC-7674

CryptoDuels uses classic `approve` + `transferFrom`. Below is the full landscape, why we picked classic, and when each alternative applies.

### 1a. EIP-2612 Permit (gasless off-chain approval)

Ronin CCIP Bridged USDC does NOT implement `permit()` — confirmed by ABI inspection; calling it reverts. Runtime check for future-proofing: read `DOMAIN_SEPARATOR` with `erc20PermitAbi`; a throw means no permit support. Result for Ronin USDC (mainnet and Saigon): false → classic `approve` → deposit.

Native USDC on Ethereum/Arbitrum/Base supports EIP-2612 permit AND EIP-3009 `transferWithAuthorization`; CCIP Bridged USDC (Ronin) supports neither. Re-evaluate if Ronin gets native USDC via CCTP V3 (planned 2026).

### 1b. Uniswap Permit2 (universal signature-based approvals)

Permit2 is a singleton contract (`0x000000000022d473030f116ddee9f6b43ac78ba3`) that wraps any ERC-20 with off-chain signature approvals:

Flow: one-time `approve(PERMIT2_CONTRACT, MaxUint256)`, then off-chain EIP-712 sub-approvals per dApp, in two modes — **AllowanceTransfer** (persistent allowance with deadline) and **SignatureTransfer** (one-shot signed transfer).

**Permit2 deployment (verified 2026-05-01):** Ethereum, Optimism, Arbitrum, Polygon, Celo, Base — and growing across Uniswap-supported chains. **NOT deployed on Ronin.**

**CryptoDuels does NOT use Permit2 because:**
- Not deployed on Ronin (no canonical address)
- Requires trusting the Permit2 contract with unlimited approval (shifts risk, does not remove it)
- CryptoDuels deposits are infrequent (not DEX-style high-frequency swaps)
- Allowances live INSIDE Permit2 — `USDC.allowance()` will not show them, complicating audit/inspection

**If Permit2 were on Ronin:** Still prefer exact approval for CryptoDuels. Permit2 shines for DEX aggregators with many token pairs and frequent approvals — not single-vault deposits.

### 1c. EIP-3009 transferWithAuthorization (signed one-time transfer)

Built into Circle's native FiatToken on Ethereum/L2s — eliminates the approval step entirely. User signs an off-chain authorization, contract calls `transferWithAuthorization` to pull tokens in a single tx.

**Status on Ronin USDC:** NOT supported (CCIP bridged token). Skip.

### 1d. ERC-7674 Transient Approvals (draft, advancing)

ERC-7674 proposes `temporaryApprove(spender, value)` using EIP-1153 transient storage. The allowance exists only for the current transaction and auto-clears after.

**Status (May 2026; reconfirmado 2026-11-24: sigue en Review, NO Final — https://eips.ethereum.org/EIPS/eip-7674):** Still draft. Circle's official blog now endorses temporary approvals as "a cheaper & safer way to do DeFi" — gas cost ~10% of classic approve. Combined with EIP-7702, an EOA can set a temp approval and execute the DeFi action atomically in the same transaction.

**CryptoDuels impact:** None for MVP. Monitor for post-EIP-7702 mainstream adoption — could simplify `useDepositFlow` to a single tx.

### 1e. OpenZeppelin v5.x: safeApprove deprecated

`@openzeppelin/contracts@^5.0.0` removed `SafeERC20.safeApprove`. Use `safeIncreaseAllowance` / `safeDecreaseAllowance` for atomic relative changes — they internally handle the race condition without requiring approve-to-zero.

**CryptoDuels impact:** Vault contract uses `transferFrom` directly, not `safeApprove`. No change needed. Document for future contracts that mediate ERC-20 spend on user behalf.

### 1f. Decision Matrix

| Method | Ronin USDC | UX | Security | CryptoDuels? |
|--------|-----------|-----|----------|-------------|
| Classic `approve` (exact) | Yes | 2 tx | Exact exposure | **YES** |
| EIP-2612 `permit` | No | 1 tx | Expiry-based | No (not supported) |
| Permit2 | No (not deployed) | 1 tx + sign | Granular | No |
| EIP-3009 `transferWithAuthorization` | No | 1 tx | One-time | No (not supported) |
| ERC-7674 transient | No (draft) | 1 tx | Zero residual | No (future) |
| EIP-7702 + temp approval | No (draft) | 1 tx | Atomic + zero residual | No (future) |

---

## 2. Approval Front-Running Mitigation

The classic ERC-20 `approve` has a known front-running vector: if you change an approval from N to M, a spender can front-run the second `approve` and spend both N and M.

**Concrete attack:**
1. Alice approves Bob for 100 USDC.
2. Alice submits `approve(Bob, 50)` to reduce.
3. Bob front-runs with `transferFrom(Alice, ..., 100)` at higher gas.
4. Alice's tx mines → Bob now has 50 fresh allowance.
5. Bob calls `transferFrom(Alice, ..., 50)`. Total drained: 150.

**CryptoDuels mitigation:** Since we use exact approval per deposit and the Vault contract only calls `transferFrom` once per deposit (consuming the entire allowance), this attack is impractical in our flow. However, for defense-in-depth — and for any future flow where partial consumption is possible:

```typescript
// Approve-to-zero-then-set pattern (when changing an existing non-zero allowance)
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

**Why CryptoDuels skips this in `useDepositFlow`:** Our flow checks `freshAllowance >= amount` and only approves if insufficient. The Vault's `deposit()` calls `transferFrom` for the exact amount, consuming the entire allowance. No partial spending window exists per duel.

**Standing approvals threat (2022–2023 drainer context):** Drainer attacks exploited dormant unlimited allowances on contracts the user had forgotten about. Even the classic exact-approval pattern leaves residual allowance if a deposit fails between approve and deposit. Mitigation: surface "Revoke approval" UX in wallet settings, and use `revokeApproval()` (section 6 of SKILL.md) after long-idle periods.

---

## 3. Batch Approve + Deposit (EIP-5792 — standard Final, wallet support is the gate)

**EIP-5792 (Wallet Call API: `wallet_sendCalls`, `wallet_getCallsStatus`, `wallet_showCallsStatus`, `wallet_getCapabilities`) es Final** ([spec](https://eips.ethereum.org/EIPS/eip-5792)): el estandar no cambia, pero viem sigue exponiendolo como experimental (`sendCalls` con `experimental_fallback`). La puerta para CryptoDuels es la capability reportada en runtime, no el estado del EIP. Wagmi v2 expone `useWriteContracts` (`wagmi/experimental`) para wallets con batch: combina approve + deposit en una accion.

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
```

**Status (sin evidencia de cambio a 2026-11-17):** ni Ronin Wallet ni Tanto Widget anuncian EIP-5792; ser Final no altera eso — `atomicBatch` sigue siendo la unica puerta valida. Use only as progressive enhancement:

```typescript
import { useCapabilities } from "wagmi/experimental";

const { data: capabilities } = useCapabilities();
const supportsBatch = capabilities?.[chainId]?.atomicBatch?.supported ?? false;

// In component: render either useBatchDeposit() or useDepositFlow() based on flag
```

Always fall back to the 2-step flow (`useDepositFlow` in SKILL.md §2.2) when batch is unavailable.

---

## 4. Wagmi `tempo` namespace (deprecated / experimental)

Wagmi recently introduced `wagmi/tempo` with token-specific helpers like `Hooks.token.useApprove` and `Hooks.zone.useDepositStatus` (sync waits for receipt; async returns hash immediately).

> **Breaking (2026-07):** wagmi 3.7.4 removed `Hooks.zone.useDepositStatus` ([source](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.4)). viem 2.55.8 removed `portalAddresses` from `viem/tempo` ([source](https://github.com/wevm/viem/releases/tag/viem%402.55.8)).
>
> **Breaking (2026-08, scoped to `viem/tempo` only — no CryptoDuels impact):** viem 2.56.0 renamed `Abis.abis` → `Abis.all`, moved `viem/tempo/zones` into `viem/tempo`, replaced curried Zone factories with built-in definitions + `Zone.from`, and swapped per-chain portal registries for `Addresses.zonePortal(id)` ([source](https://github.com/wevm/viem/releases/tag/viem%402.56.0)); 2.56.1 patched Tempo declaration emit ([source](https://github.com/wevm/viem/releases/tag/viem%402.56.1)); 2.56.2–2.56.7 improved `parseEventLogs` RpcLog normalization — no impact (https://github.com/wevm/viem/releases).
>
> viem 2.57.0 also removed `viem/public` (`viem/abi`, `viem/contract`, `viem/wallet` went in 2.56.x). CryptoDuels never imports `viem/tempo`, so the bump is inert — and it already happened: the repo runs **2.57.16 con pin exacto** en los cinco `package.json`, con `--frozen-lockfile` en CI. Si Tempo se adopta alguna vez, mantener el pin exacto (viem rompe tempo en minors).

**Status (July 2026):** Experimental, now partially broken in wagmi 3.x. API surface unstable. Do NOT adopt for CryptoDuels production code yet — the existing `useDepositFlow` (SKILL.md §2.2) gives finer control over the multi-step state machine.

Monitor `wagmi/tempo` for stable release — when it reaches GA, evaluate replacing the manual approve+wait+deposit choreography in `useDepositFlow`.

---

## 5. Full DepositButton component (production-grade UI)

The minimal binding in SKILL.md §4 is enough for tests; production UI needs the 2-step badge, balance hint, accessible spinner, and success callback.

```tsx
// apps/web/src/wallet/DepositButton.tsx
"use client";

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
    if (step === "done" || step === "error") { reset(); return; }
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

      {usdcBalance !== undefined && (
        <p className="text-xs text-muted-foreground text-right">
          Balance: {formatUnits(usdcBalance, USDC_DECIMALS)} USDC
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      )}
    </div>
  );
}

function StepBadge({ active, done, label }: { active: boolean; done: boolean; label: string }) {
  const cls = done ? "text-green-500 font-medium"
    : active ? "text-primary font-medium"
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

## 6. useWaitForTransactionReceipt - Reactive Hook

See wagmi docs for full hook. Key: use hash from writeContract to track confirmation.


Re-open this skill when ANY of the following happens:

| Trigger | What changes |
|---------|--------------|
| Permit2 deployed canonically on Ronin | Re-evaluate §1b — could simplify multi-token flows |
| Tanto Widget / Ronin Wallet ships EIP-5792 `atomicBatch` | Promote §3 batch flow from experimental to default. El EIP ya es Final (2026); el blocker es la wallet, no el estandar |
| CCTP V3 brings native USDC to Ronin | Native FiatToken supports `permit()` + `transferWithAuthorization` — rewrite §1a, §1c |
| EIP-7702 + ERC-7674 mainstream | Single-tx atomic deposit becomes possible — rewrite `useDepositFlow` |
| `wagmi/tempo` token hooks reach GA | Replace manual approve+wait choreography with hook abstraction |
| viem 3.0 reaches `latest` (currently only `3.0.0-next.15` on dist-tag `next` — [source](https://registry.npmjs.org/viem)) | Audit `parseEventLogs`, `erc20Abi`, and Token Actions against the new major before bumping; the exact `2.57.16` pin will NOT auto-pull v3, so this is a deliberate migration. viem 2.57.0 `logIndex`/`transactionIndex` bigint→number change must be verified against v3 behavior |
| viem 2.58.4 bump lands in the repo | Desbloquea `signal` en `waitForTransactionReceipt` (2.57.18) para abortar waits de approve/deposit en unmount, y las caches acotadas de 2.58.0; actualizar §1.5.5/§2.2 y `rules.yaml` |

---

## 8. On-Chain Event Verification — Full Helpers

Companion to SKILL.md §2.4. After each tx mines, parse the receipt and confirm the contract emitted the exact value requested. Both helpers throw on event-missing or value-mismatch — caller surfaces a UX error per case.

### Verify the `Approval` event after approve

```typescript
// apps/web/src/wallet/verifyApproval.ts
import { parseEventLogs, erc20Abi, type Hash } from "viem";
import type { PublicClient } from "viem";
import { VAULT_ADDRESS } from "@/shared/constants";

export async function verifyApprovalEvent(
  publicClient: PublicClient,
  txHash: Hash,
  expectedAmount: bigint,
  ownerAddress: `0x${string}`,
): Promise<void> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  const logs = parseEventLogs({
    abi: erc20Abi,
    eventName: "Approval",
    logs: receipt.logs,
    args: { owner: ownerAddress, spender: VAULT_ADDRESS },
  });
  if (logs.length === 0) {
    throw new Error("Approval event not found in tx receipt — tx may have not approved");
  }
  const approvedValue = logs[0].args.value;
  if (approvedValue !== expectedAmount) {
    throw new Error(`Approval mismatch: expected ${expectedAmount}, got ${approvedValue}`);
  }
}
```

### Verify the `Deposited` event after deposit

```typescript
// apps/web/src/wallet/verifyDeposit.ts
import { parseEventLogs, type Hash } from "viem";
import type { PublicClient } from "viem";
import { vaultAbi } from "@/contracts/vault";

export async function verifyDepositEvent(
  publicClient: PublicClient,
  txHash: Hash,
  expectedAmount: bigint,
  playerAddress: `0x${string}`,
): Promise<void> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  const logs = parseEventLogs({
    abi: vaultAbi,
    eventName: "Deposited",
    logs: receipt.logs,
    args: { player: playerAddress },
  });
  if (logs.length === 0) {
    throw new Error("Deposited event not found — deposit may not have been recorded");
  }
  const depositedAmount = logs[0].args.amount;
  if (depositedAmount !== expectedAmount) {
    throw new Error(`Deposit amount mismatch: expected ${expectedAmount}, got ${depositedAmount}`);
  }
}
```
