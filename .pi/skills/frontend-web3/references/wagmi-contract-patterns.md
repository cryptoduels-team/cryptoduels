# Wagmi Contract Patterns — Full Reference

## Read Contract (Player Balance)

```typescript
import { useReadContract } from "wagmi";
import { formatUnits } from "viem";
import { vaultAbi } from "@cryptoduels/shared/abi";
import { VAULT_ADDRESS } from "@cryptoduels/shared/constants";

export function usePlayerBalance(address?: `0x${string}`) {
  const { data, isLoading, error, refetch } = useReadContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: "balances",
    args: address ? [address] : undefined,
    query: {
      enabled: !!address,
      refetchInterval: 10_000, // Auto-refresh every 10s
    },
  });

  return {
    balance: data as bigint | undefined,
    formatted: data ? formatUnits(data as bigint, 6) : "0",
    isLoading,
    error,
    refetch,
  };
}
```

## Write Contract (Deposit with 2-Step Approve)

```typescript
import { useState } from "react";
import { useWriteContract } from "wagmi";
import { waitForTransactionReceipt } from "wagmi/actions";
import { parseUnits, erc20Abi } from "viem";
import { wagmiConfig } from "@/lib/wagmi";
import { vaultAbi } from "@cryptoduels/shared/abi";
import { USDC_ADDRESS, VAULT_ADDRESS } from "@cryptoduels/shared/constants";

type DepositStep = "idle" | "approving" | "depositing" | "confirming" | "done" | "error";

export function useDeposit() {
  const [step, setStep] = useState<DepositStep>("idle");
  const [error, setError] = useState<string | null>(null);
  const { writeContractAsync } = useWriteContract();

  async function deposit(amount: string) {
    const parsedAmount = parseUnits(amount, 6);
    setStep("approving");
    setError(null);

    try {
      // Step 1: Exact approval — NEVER MaxUint256
      const approveTx = await writeContractAsync({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: "approve",
        args: [VAULT_ADDRESS, parsedAmount],
      });
      await waitForTransactionReceipt(wagmiConfig, { hash: approveTx });

      // Step 2: Deposit into vault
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
      setError(err instanceof Error ? err.message : "Transaction failed");
    }
  }

  function reset() {
    setStep("idle");
    setError(null);
  }

  return { deposit, step, error, reset };
}
```

## Write Contract (Withdraw — 1-Step)

```typescript
import { useState } from "react";
import { useWriteContract } from "wagmi";
import { waitForTransactionReceipt } from "wagmi/actions";
import { parseUnits } from "viem";
import { wagmiConfig } from "@/lib/wagmi";
import { vaultAbi } from "@cryptoduels/shared/abi";
import { VAULT_ADDRESS } from "@cryptoduels/shared/constants";

export function useWithdraw() {
  const [isPending, setIsPending] = useState(false);
  const { writeContractAsync } = useWriteContract();

  async function withdraw(amount: string) {
    setIsPending(true);
    try {
      const hash = await writeContractAsync({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "withdraw",
        args: [parseUnits(amount, 6)],
      });
      await waitForTransactionReceipt(wagmiConfig, { hash });
    } finally {
      setIsPending(false);
    }
  }

  return { withdraw, isPending };
}
```

## Watch Contract Event (Duel Result Verification)

```typescript
import { useWatchContractEvent } from "wagmi";
import { vaultAbi } from "@cryptoduels/shared/abi";
import { VAULT_ADDRESS } from "@cryptoduels/shared/constants";

export function useDuelResultVerification(
  duelId: bigint | undefined,
  onVerified: (winner: `0x${string}`, prize: bigint) => void,
) {
  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "DuelResolved",
    enabled: !!duelId,
    onLogs: (logs) => {
      const match = logs.find((l) => l.args.duelId === duelId);
      if (match) {
        onVerified(match.args.winner!, match.args.prize!);
      }
    },
  });
}
```

## Transaction Receipt Pattern

```typescript
import { useWriteContract, useWaitForTransactionReceipt } from "wagmi";

function TransactionExample() {
  const { data: hash, isPending, writeContract } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  // UI states:
  // isPending → "Confirm in wallet..."
  // hash && isConfirming → "Waiting for confirmation..."
  // isSuccess → "Transaction confirmed!"
  // !isPending && !hash → idle
}
```

## Gas Estimation (EIP-1559)

```typescript
import { useEstimateFeesPerGas } from "wagmi";

function GasDisplay() {
  const { data: fees } = useEstimateFeesPerGas({ chainId: 2020 });

  // fees?.maxFeePerGas — total fee cap per gas unit
  // fees?.maxPriorityFeePerGas — priority tip for validators

  // Wagmi auto-estimates gas in useWriteContract
  // Only use this hook for display purposes
}
```

## Read Multiple Contracts (Batch)

```typescript
import { useReadContracts } from "wagmi";

function useDuelInfo(duelId: bigint) {
  const { data } = useReadContracts({
    contracts: [
      {
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "duels",
        args: [duelId],
      },
      {
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "tiers",
        args: [tierId],
      },
    ],
  });

  const duel = data?.[0]?.result;
  const tier = data?.[1]?.result;
  return { duel, tier };
}
```

## Error Handling Patterns

Common Wagmi/viem errors and user-friendly messages:

```typescript
function getTransactionErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  if (message.includes("User rejected")) return "Transaction cancelled by user";
  if (message.includes("insufficient funds")) return "Insufficient RON for gas";
  if (message.includes("InsufficientBalance")) return "Insufficient USDC balance";
  if (message.includes("PlayerInDuel")) return "You are already in a duel";
  if (message.includes("TierNotActive")) return "This tier is not active";

  return "Transaction failed. Please try again.";
}
```
