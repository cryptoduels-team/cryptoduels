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

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when needed:
> - `references/hook-implementation.md` — load only when implementing `useVerifyDuelResult` or `DuelResultVerifier`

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

Full implementation: [references/hook-implementation.md](references/hook-implementation.md).

Key implementation details:
- `resolvedRef` prevents double-resolution if both WS and chain event arrive
- `timeoutRef` starts on WS arrival, cleared when chain event comes or on unmount
- `useWatchContractEvent` with `enabled: !!duelId` — disabled when no active duel
- `onLogs` wrapped in `useCallback([duelId, gameType, wsResult])` — stable reference
- Cross-validate: `wsResult?.winner.toLowerCase() === chainWinner.toLowerCase()`
- `VRF_TIMEOUT_MS = 30_000` — give 4× margin over expected ~6-8s

Types: `VerificationStatus` = `"idle" | "waiting" | "optimistic" | "verified" | "finalized" | "discrepancy" | "timeout"`

---

## 5. Verification UI Component

Full `DuelResultVerifier` TSX component: [references/hook-implementation.md](references/hook-implementation.md).

Key rules:
- Show prize amount ONLY when `status === "verified"` — never from WS alone
- `role="status" aria-live="polite"` on wrapper — screen reader announces updates
- `role="alert"` on discrepancy and timeout states — urgent announcement
- Gate withdraw CTA on `status === "timeout"` with `onCancelDuel` callback

---

## 6. Race Condition Handling

```
Scenario A (normal):  WS arrives → show animation → DuelResolved event → verify ✓
Scenario B (event first): DuelResolved arrives before WS → store event → WS arrives → verify immediately
Scenario C (WS only): WS arrives, event never comes → timeout after 30s → show cancelDuel CTA
Scenario D (no WS): DuelResolved arrives, WS was lost → hook still verifies from chain alone
```

**Implementation pattern for scenario B** — use `pendingChainResultRef` to store event even if WS hasn't arrived. Full pattern in [references/hook-implementation.md](references/hook-implementation.md) under "Race Condition: Event Arrives Before WS".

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
