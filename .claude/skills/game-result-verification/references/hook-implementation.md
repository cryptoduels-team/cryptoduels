# Game Result Verification — Hook Implementation

Full implementation of `useVerifyDuelResult` and `DuelResultVerifier`. Load when implementing these components.

## useVerifyDuelResult Hook

```typescript
// apps/web/src/duels/useVerifyDuelResult.ts
"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useWatchContractEvent, useBlockNumber } from "wagmi";
import { vaultAbi } from "@/contracts/vault-abi";
import { interpretSeed } from "@/games/seed-interpreter";

const VAULT_ADDRESS = process.env.NEXT_PUBLIC_VAULT_ADDRESS as `0x${string}`;
const VRF_TIMEOUT_MS = 30_000; // 30s — VRF expected ~6-8s, give 4× margin

export type VerificationStatus =
  | "idle"
  | "waiting"
  | "optimistic"
  | "verified"
  | "finalized"
  | "discrepancy"
  | "timeout";

export interface WsResult {
  duelId: bigint;
  winner: `0x${string}`;
  gameType: number;
}

export interface VerificationState {
  status: VerificationStatus;
  /** Seed from on-chain event — undefined until verified */
  onChainSeed?: bigint;
  /** Winner from on-chain event — authoritative */
  onChainWinner?: `0x${string}`;
  /** Prize from on-chain event (bigint, 6 decimals USDC) */
  onChainPrize?: bigint;
  /** Result derived from on-chain seed */
  gameResult?: ReturnType<typeof interpretSeed>;
  /** True if WS winner matches on-chain winner */
  isVerified: boolean;
}

export function useVerifyDuelResult(
  duelId: bigint | undefined,
  wsResult: WsResult | null,
  gameType: number
): VerificationState {
  const [state, setState] = useState<VerificationState>({
    status: "idle",
    isVerified: false,
  });
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolvedRef = useRef(false);

  // Transition to optimistic when WS result arrives
  useEffect(() => {
    if (!wsResult || !duelId) return;
    if (resolvedRef.current) return;

    setState((prev) => ({
      ...prev,
      status: "optimistic",
    }));

    // Start timeout — if chain event doesn't arrive, show cancelDuel CTA
    timeoutRef.current = setTimeout(() => {
      if (!resolvedRef.current) {
        setState((prev) =>
          prev.status !== "verified" && prev.status !== "finalized"
            ? { ...prev, status: "timeout", isVerified: false }
            : prev
        );
      }
    }, VRF_TIMEOUT_MS);

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [wsResult, duelId]);

  // Set to waiting when duel is matched but no WS result yet
  useEffect(() => {
    if (duelId && !wsResult && state.status === "idle") {
      setState((prev) => ({ ...prev, status: "waiting" }));
    }
  }, [duelId, wsResult, state.status]);

  // Watch for on-chain DuelResolved event
  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "DuelResolved",
    enabled: !!duelId,
    onLogs: useCallback(
      (logs: any[]) => {
        if (resolvedRef.current) return;

        const match = logs.find(
          (l) => l.args?.duelId !== undefined && l.args.duelId === duelId
        );
        if (!match) return;

        resolvedRef.current = true;
        if (timeoutRef.current) clearTimeout(timeoutRef.current);

        const { winner, randomSeed, prize } = match.args as {
          winner: `0x${string}`;
          randomSeed: bigint;
          prize: bigint;
        };

        const gameResult = interpretSeed(gameType, randomSeed);

        // Cross-validate: WS winner vs on-chain winner
        const wsWinner = wsResult?.winner?.toLowerCase();
        const chainWinner = winner.toLowerCase();
        const matches = !wsResult || wsWinner === chainWinner;

        setState({
          status: matches ? "verified" : "discrepancy",
          onChainSeed: randomSeed,
          onChainWinner: winner,
          onChainPrize: prize,
          gameResult,
          isVerified: matches,
        });
      },
      [duelId, gameType, wsResult]
    ),
  });

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      resolvedRef.current = false;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return state;
}
```

## DuelResultVerifier UI Component

```tsx
// apps/web/src/duels/DuelResultVerifier.tsx
"use client";

import { useVerifyDuelResult, WsResult } from "./useVerifyDuelResult";
import { formatUnits } from "viem";

interface Props {
  duelId: bigint;
  wsResult: WsResult | null;
  gameType: number;
  playerAddress: `0x${string}`;
  onCancelDuel?: () => void;
}

export function DuelResultVerifier({
  duelId,
  wsResult,
  gameType,
  playerAddress,
  onCancelDuel,
}: Props) {
  const { status, onChainPrize, onChainWinner, isVerified } =
    useVerifyDuelResult(duelId, wsResult, gameType);

  const isWinner =
    onChainWinner?.toLowerCase() === playerAddress.toLowerCase();

  return (
    <div role="status" aria-live="polite">
      {status === "waiting" && (
        <p>Resolviendo duelo... (~6s)</p>
      )}

      {status === "optimistic" && wsResult && (
        <p>
          Resultado provisional —{" "}
          <span aria-label="verificando en blockchain">verificando...</span>
        </p>
      )}

      {status === "verified" && (
        <div>
          <span aria-label="Resultado verificado en blockchain">
            ✓ Verificado on-chain
          </span>
          {/* ONLY show prize amount after chain verification */}
          {isWinner && onChainPrize !== undefined && (
            <p>
              Ganaste {formatUnits(onChainPrize, 6)} USDC
            </p>
          )}
        </div>
      )}

      {status === "discrepancy" && (
        <div role="alert">
          <strong>Discrepancia detectada</strong>
          <p>El resultado del servidor no coincide con la blockchain.</p>
          <p>El resultado on-chain es el válido.</p>
        </div>
      )}

      {status === "timeout" && (
        <div role="alert">
          <p>El VRF tardó más de lo esperado.</p>
          {onCancelDuel && (
            <button onClick={onCancelDuel}>Cancelar duelo y recuperar fondos</button>
          )}
        </div>
      )}
    </div>
  );
}
```

## Race Condition: Event Arrives Before WS

For Scenario B (chain event arrives before WS notification), extend the hook with a `pendingChainResultRef`:

```typescript
// Inside useVerifyDuelResult — add pending chain result ref
const pendingChainResultRef = useRef<{
  winner: `0x${string}`;
  randomSeed: bigint;
  prize: bigint;
} | null>(null);

// In onLogs — store even if wsResult is null:
pendingChainResultRef.current = { winner, randomSeed, prize };
if (wsResult) {
  // cross-validate immediately
} else {
  // WS may arrive later — transition to verified from chain alone
  setState({ status: "verified", onChainSeed: randomSeed, ... });
}

// In the wsResult useEffect — check if event already arrived:
if (pendingChainResultRef.current) {
  // event already here — skip optimistic, go straight to verified
  const { winner, randomSeed, prize } = pendingChainResultRef.current;
  // cross-validate and setState verified/discrepancy
}
```
