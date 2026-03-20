---
name: game-result-verification
description: On-chain game result verification in React for CryptoDuels — watching DuelResolved events (Wagmi v2), cross-validating WS notifications against chain, deterministic seed interpretation per game type (CoinFlip/Dice/HigherLower), verification state machine (pending → optimistic → verified → finalized), useVerifyDuelResult hook, race condition handling, and security model for fund-related result display.
trigger: "cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend"
scope: frontend
auto_invoke:
  - "verificar resultado de duelo contra blockchain"
  - "implementar useVerifyDuelResult"
  - "mostrar resultado verificado on-chain"
  - "watch DuelResolved event en React"
  - "seed interpretation por game type"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/verification/**"
    - "**/verify/**"
    - "**/games/**/*.tsx"
    - "**/duel-result/**"
    - "**/useVerify*"
    - "**/DuelResult*"
    - "**/result-verification*"
  bashPattern:
    - "verification"
    - "verify"
    - "DuelResolved"
  priority: 85
---

# Game Result Verification — CryptoDuels

Verify duel outcomes on-chain before showing authoritative results. The WS notification is optimistic; the `DuelResolved` event is canonical.

**Complementary skills (do NOT duplicate):**
- `frontend-web3` → Wagmi hooks, `useWatchContractEvent` setup
- `add-game` → game plugin system, `interpretResult` per game
- `framer-motion-game-animations` → result animations tied to seed
- `defi-security` → trust model, why verification matters

---

## 1. Trust Model

```
WS notification  →  optimistic  (fast, ~0ms, backend-provided)
Pending tx       →  likely      (tx in mempool, ~1s)
DuelResolved log →  verified    (on-chain, ~6s, authoritative)
N confirmations  →  finalized   (irreversible, use 3+ blocks on Ronin)
```

**Rules:**
- Show game animation on WS result (good UX)
- Show "You won X USDC" **only after** `DuelResolved` event confirmed
- Seed ALWAYS from on-chain event — NEVER from WS payload
- Backend is a "trusted facilitator" — if it lies, chain catches it

---

## 2. Verification State Machine

```
        ┌──────────┐
        │  IDLE    │  (no active duel)
        └────┬─────┘
             │ duel matched (WS: duel_matched)
             ▼
        ┌──────────┐
        │ WAITING  │  (VRF pending, show countdown ~6s)
        └────┬─────┘
             │ WS: duel_result arrives
             ▼
        ┌──────────────┐
        │  OPTIMISTIC  │  (show animation, winner from WS)
        └──────┬───────┘
               │ DuelResolved event received
        ┌──────▼───────┐
        │   VERIFIED   │  (show verified badge, seed from chain)
        └──────┬───────┘
               │ 3+ confirmations
        ┌──────▼───────┐
        │  FINALIZED   │  (balance updated, allow withdraw)
        └──────────────┘

        ┌──────────────┐
        │  DISCREPANCY │  (WS winner ≠ chain winner — critical alert)
        └──────────────┘

        ┌──────────────┐
        │   TIMEOUT    │  (no DuelResolved after ~30s — show cancelDuel CTA)
        └──────────────┘
```

---

## 3. Seed Interpretation Per Game Type

These functions mirror the on-chain resolver exactly. Use `bigint` throughout.

```typescript
// apps/web/src/games/seed-interpreter.ts

export interface GameResult {
  winner: 1 | 2;
  details: Record<string, unknown>;
}

/** CoinFlip (gameType 0): seed % 2 == 0 → player1 wins (Heads) */
export function interpretCoinFlip(seed: bigint): GameResult {
  const flip = seed % 2n;
  return {
    winner: flip === 0n ? 1 : 2,
    details: {
      player1Side: "HEADS",
      player2Side: "TAILS",
      result: flip === 0n ? "HEADS" : "TAILS",
    },
  };
}

/** Dice (gameType 1): each player draws 1-6, higher wins; bit 16 breaks ties */
export function interpretDice(seed: bigint): GameResult {
  const p1Roll = Number(seed % 6n) + 1;
  const p2Roll = Number((seed >> 8n) % 6n) + 1;
  const tiebreak = Number((seed >> 16n) % 2n);
  const winner: 1 | 2 =
    p1Roll > p2Roll ? 1 : p1Roll < p2Roll ? 2 : tiebreak === 0 ? 1 : 2;
  return { winner, details: { p1Roll, p2Roll } };
}

/** HigherLower (gameType 2): each player draws 1-100, higher wins; bit 16 breaks ties */
export function interpretHigherLower(seed: bigint): GameResult {
  const p1Value = Number(seed % 100n) + 1;
  const p2Value = Number((seed >> 8n) % 100n) + 1;
  const tiebreak = Number((seed >> 16n) % 2n);
  const winner: 1 | 2 =
    p1Value > p2Value ? 1 : p1Value < p2Value ? 2 : tiebreak === 0 ? 1 : 2;
  return { winner, details: { p1Value, p2Value } };
}

/** Dispatch by gameType number (mirrors contract gameType IDs) */
export function interpretSeed(gameType: number, seed: bigint): GameResult {
  switch (gameType) {
    case 0: return interpretCoinFlip(seed);
    case 1: return interpretDice(seed);
    case 2: return interpretHigherLower(seed);
    default: throw new Error(`Unknown gameType: ${gameType}`);
  }
}
```

---

## 4. useVerifyDuelResult Hook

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

---

## 5. Verification UI Component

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

---

## 6. Race Condition Handling

```
Scenario A (normal):  WS arrives → show animation → DuelResolved event → verify ✓
Scenario B (event first): DuelResolved arrives before WS → store event → WS arrives → verify immediately
Scenario C (WS only): WS arrives, event never comes → timeout after 30s → show cancelDuel CTA
Scenario D (no WS): DuelResolved arrives, WS was lost → hook still verifies from chain alone
```

**Implementation pattern for scenario B** — store event result even if WS hasn't arrived:

```typescript
// Inside useWatchContractEvent onLogs, save to ref even if wsResult is null:
const pendingChainResultRef = useRef<ChainResult | null>(null);

// In onLogs:
pendingChainResultRef.current = { winner, randomSeed, prize };
if (wsResult) {
  // cross-validate immediately
} else {
  // WS may arrive later — transition to verified when it does
  setState({ status: "verified", ... });
}

// In the wsResult useEffect, also check pendingChainResultRef:
if (pendingChainResultRef.current) {
  // event already arrived — skip optimistic, go straight to verified
}
```

---

## 7. DuelResolved Event ABI Reference

The event emitted by `CryptoDuelsVault`:

```typescript
// Expected shape — confirm against deployed contract ABI
{
  name: "DuelResolved",
  type: "event",
  inputs: [
    { name: "duelId",     type: "bytes32", indexed: true },
    { name: "winner",     type: "address", indexed: true },
    { name: "randomSeed", type: "uint256", indexed: false },
    { name: "prize",      type: "uint256", indexed: false },  // net prize (after fee)
    { name: "fee",        type: "uint256", indexed: false },
  ],
}
```

Key field: `randomSeed` is the raw VRF output. Apply `interpretSeed(gameType, randomSeed)` to derive the visual result.

---

## 8. Security Considerations

| Rule | Reason |
|------|--------|
| Never show prize amount from WS alone | Backend could lie about prize amount |
| Seed always from on-chain event | WS seed could be fabricated |
| Show discrepancy alert if WS ≠ chain | Detects compromised backend |
| `cancelDuel()` CTA after VRF timeout | User always has exit path |
| Do not block withdraw on verification state | `withdraw()` is always available |
| Never disable cancelDuel UI if status == timeout | Contract allows cancel after 100 blocks |

**Malicious WS server scenario:**
- Backend sends fake winner → frontend shows optimistic wrong result
- `DuelResolved` event arrives with real winner
- Hook detects discrepancy → shows alert + correct on-chain result
- User is informed; funds go to actual chain winner regardless

---

## 9. Common Pitfalls

| Pitfall | Correct Approach |
|---------|-----------------|
| Using WS `seed` field for animation | Always use `randomSeed` from `DuelResolved` event |
| Showing "You won X USDC" before chain event | Gate fund display on `status === "verified"` |
| Not cleaning up event watcher on unmount | `useWatchContractEvent` enabled flag + useEffect cleanup |
| Comparing addresses with `===` (case mismatch) | `.toLowerCase()` both sides before comparing |
| `JSON.stringify(onChainSeed)` — throws on BigInt | Convert to string: `onChainSeed.toString()` |
| Treating Dice tiebreak as random | Bit 16 of seed is deterministic — same seed = same tiebreak always |
| Watching DuelResolved when duelId is undefined | Set `enabled: !!duelId` on `useWatchContractEvent` |
| Showing discrepancy for null wsResult | Only cross-validate if `wsResult !== null` |
| Blocking game animation on verification | Run animation immediately on WS result; verify in parallel |

---

## 10. Verification for Each Game Type

### CoinFlip — Display
```tsx
const { details } = interpretCoinFlip(onChainSeed);
// details.result === "HEADS" | "TAILS"
// Animate: coin spinning → lands on result
// Trigger animation only after seed available (use onChainSeed, not WS)
```

### Dice — Display
```tsx
const { details } = interpretDice(onChainSeed);
// details.p1Roll: 1-6, details.p2Roll: 1-6
// Animate: both dice rolling → stop at exact values from seed
// Values are deterministic — same seed = same roll every replay
```

### HigherLower — Display
```tsx
const { details } = interpretHigherLower(onChainSeed);
// details.p1Value: 1-100, details.p2Value: 1-100
// Animate: numbers counting up → reveal → highlight higher
// Replayable from seed alone — link sharable replay to duelId
```

**Replay from seed:** Any user can recompute the game outcome from `randomSeed` in the `DuelResolved` event. This is the verifiability guarantee — no trust required.

---

## 11. Reference Map

| Reference | When to read |
|-----------|-------------|
| `docs/GAMES.md` | Exact seed formulas per game type |
| `docs/SECURITY.md` §Trust Model | Backend trust boundaries |
| `frontend-web3` skill §6 | `useWatchContractEvent` setup |
| `add-game` skill | Full game plugin structure |
| `framer-motion-game-animations` skill | Animation components tied to seed |
