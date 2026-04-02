---
name: game-result-verification
description: On-chain game result verification in React for CryptoDuels — watching DuelResolved events (Wagmi v2 + viem), cross-validating WS notifications against chain, deterministic seed interpretation per game type (CoinFlip/Dice/HigherLower), verification state machine (pending → optimistic → verified → mismatch), useDuelResultVerification hook, polling fallback, race condition handling, and security model for fund-related result display.
trigger: "cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend"
scope: frontend
auto_invoke:
  - "verificar resultado de duelo contra blockchain"
  - "implementar useDuelResultVerification"
  - "mostrar resultado verificado on-chain"
  - "watch DuelResolved event en React"
  - "seed interpretation por game type"
  - "replay de duelo o historial de duelos"
  - "fairness disclosure o verificación pública"
  - "página /verify para verificar duelos"
  - "polling fallback para eventos on-chain"
  - "getContractEvents para historial de duelos"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/verification/**"
    - "**/verify/**"
    - "**/games/**/*.tsx"
    - "**/duel-result/**"
    - "**/useVerify*"
    - "**/useDuelResult*"
    - "**/DuelResult*"
    - "**/result-verification*"
    - "**/replay/**"
    - "**/history/**"
    - "**/verify/page*"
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
> - `references/hook-implementation.md` — load only when implementing `useDuelResultVerification` or `DuelResultVerifier`
> - `references/replay-fairness.md` — load only when implementing replay data model, `/verify` page, or fairness UX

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

The current implementation uses a simplified state machine (`pending → optimistic → verified | mismatch`). The full design extends this:

```
        ┌──────────┐
        │ PENDING  │  (no result yet, watching for events)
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
        │   MISMATCH   │  (WS winner ≠ chain winner — Sentry fatal)
        └──────────────┘

        ┌──────────────┐
        │   TIMEOUT    │  (no DuelResolved after ~30s — show cancelDuel CTA)
        └──────────────┘
```

**Current implementation:** `apps/web/src/duels/hooks/useDuelResultVerification.ts` — uses states `pending | optimistic | verified | mismatch`. The `FINALIZED` and `TIMEOUT` states are planned extensions.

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

## 4. useDuelResultVerification Hook

The actual implementation lives at `apps/web/src/duels/hooks/useDuelResultVerification.ts`. Full reference pattern: [references/hook-implementation.md](references/hook-implementation.md).

### Current Implementation Summary

```typescript
// apps/web/src/duels/hooks/useDuelResultVerification.ts
export function useDuelResultVerification(
  duelId: bigint | undefined,
  wsWinner: `0x${string}` | undefined,
) {
  // Returns { state, verifiedResult, markOptimistic }
  // state: 'pending' | 'optimistic' | 'verified' | 'mismatch'
}
```

### Key implementation details:
- `useWatchContractEvent` with `enabled: !!VAULT_ADDRESS && !!duelId` — disabled when no active duel
- Loops through `logs` to find matching `duelId` — breaks on first match
- Cross-validates: `wsWinner.toLowerCase() !== result.winner.toLowerCase()` → `mismatch`
- Sentry fatal on mismatch with `tags: { security: 'result-mismatch' }`
- `markOptimistic()` exposed for parent to call when WS result arrives
- `chainId` passed to `useWatchContractEvent` for correct chain targeting

### useWatchContractEvent Options (Wagmi v2)

The hook supports these options — critical for Ronin:

| Option | Type | Default | CryptoDuels Use |
|--------|------|---------|-----------------|
| `address` | `Address` | required | `VAULT_ADDRESS` |
| `abi` | `Abi` | required | `vaultAbi` |
| `eventName` | `string` | required | `"DuelResolved"` |
| `enabled` | `boolean` | `true` | `!!VAULT_ADDRESS && !!duelId` |
| `chainId` | `number` | connected | `CHAIN_ID` (2020 or 202601) |
| `onLogs` | `(logs, prevLogs) => void` | required | Process and cross-validate |
| `onError` | `(error) => void` | - | Log to Sentry, trigger polling fallback |
| `poll` | `boolean` | WS: false, HTTP: true | Force `true` if Ronin WS unreliable |
| `pollingInterval` | `number` | config default | `4_000` (4s, match Ronin block time) |
| `strict` | `boolean` | `false` | `true` — reject logs that don't match ABI |
| `syncConnectedChain` | `boolean` | config default | `false` — we pin `chainId` explicitly |

**IMPORTANT:** Do NOT wrap `onLogs` in `useCallback` — React Compiler handles memoization. Manual `useCallback`/`useMemo` is banned in this project.

### Polling Fallback Behavior (viem internals)

`useWatchContractEvent` delegates to viem's `watchContractEvent` which:
1. Tries `eth_newFilter` + `eth_getFilterChanges` (filter-based polling)
2. If RPC doesn't support filters → falls back to `eth_getLogs` per block range
3. Ronin RPC may not support `eth_newFilter` — test on Saigon first
4. Even on WebSocket transport, viem uses filter polling by default — NOT `eth_subscribe`

**Known issue:** `useWatchContractEvent` can silently miss events when combined with other watched hooks (wagmi#3883). If events are missed, implement manual polling fallback (see section 6.1).

---

## 5. Verification UI Component

Full `DuelResultVerifier` TSX component: [references/hook-implementation.md](references/hook-implementation.md).

Key rules:
- Show prize amount ONLY when `state === "verified"` — never from WS alone
- `role="status" aria-live="polite"` on wrapper — screen reader announces updates
- `role="alert"` on mismatch and timeout states — urgent announcement
- Gate withdraw CTA on timeout with `onCancelDuel` callback

---

## 6. Race Condition Handling

```
Scenario A (normal):  WS arrives → markOptimistic() → DuelResolved event → verified
Scenario B (event first): DuelResolved arrives before WS → hook still verifies from chain alone
Scenario C (WS only): WS arrives, event never comes → timeout after 30s → show cancelDuel CTA
Scenario D (no WS): DuelResolved arrives, WS was lost → hook sets verified from chain data
```

**Implementation pattern for scenario B** — use `pendingChainResultRef` to store event even if WS hasn't arrived. Full pattern in [references/hook-implementation.md](references/hook-implementation.md) under "Race Condition: Event Arrives Before WS".

### 6.1 Manual Polling Fallback (after 10s)

If `useWatchContractEvent` misses the event (known wagmi bug with concurrent watchers), fall back to manual `getContractEvents` polling:

```typescript
// Polling fallback — start after 10s if still pending/optimistic
import { usePublicClient } from "wagmi";

const publicClient = usePublicClient({ chainId: CHAIN_ID });

useEffect(() => {
  if (state !== "pending" && state !== "optimistic") return;
  if (!duelId || !publicClient) return;

  const timer = setTimeout(async () => {
    if (state === "verified" || state === "mismatch") return;

    const logs = await publicClient.getContractEvents({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      eventName: "DuelResolved",
      args: { duelId },
      fromBlock: "latest", // or track specific block range
    });

    if (logs.length > 0) {
      // Process first matching log — same logic as onLogs callback
    }
  }, 10_000); // 10s fallback

  return () => clearTimeout(timer);
}, [state, duelId, publicClient]);
```

**Why `getContractEvents` over `getLogs`:** `getContractEvents` is viem's ABI-typed wrapper around `eth_getLogs`. It provides full TypeScript inference on event args — no manual `decodeEventLog` needed. Use it for both polling fallback and historical event fetching.

---

## 7. DuelResolved Event ABI Reference

The event emitted by `CryptoDuelsVault` (verified against deployed contract):

```typescript
// From apps/web/src/contracts/vault-abi.ts
{
  name: "DuelResolved",
  type: "event",
  inputs: [
    { name: "duelId",   type: "uint256", indexed: true },
    { name: "winner",   type: "address", indexed: true },
    { name: "seed",     type: "uint256", indexed: false },  // raw VRF output
    { name: "gameType", type: "uint8",   indexed: false },  // 0=CoinFlip, 1=Dice, 2=HigherLower
    { name: "prize",    type: "uint256", indexed: false },  // net prize after fee (USDC 6 dec)
    { name: "fee",      type: "uint256", indexed: false },  // fee collected (USDC 6 dec)
  ],
}
```

**Key fields:**
- `duelId` is `uint256` (NOT bytes32) — indexed, used for filtering
- `seed` (NOT `randomSeed`) — the raw VRF output. Apply `interpretSeed(gameType, seed)` to derive the visual result
- `gameType` is emitted in the event itself — no need to fetch from separate `DuelCreated` event for verification

**Companion event — DuelCreated:**
```typescript
{
  name: "DuelCreated",
  type: "event",
  inputs: [
    { name: "duelId",   type: "uint256", indexed: true },
    { name: "player1",  type: "address", indexed: true },
    { name: "player2",  type: "address", indexed: true },
    { name: "gameType", type: "uint8",   indexed: false },
    { name: "tier",     type: "uint8",   indexed: false },
    { name: "amount",   type: "uint256", indexed: false },  // entry amount per player
  ],
}
```

---

## 8. Security Considerations

| Rule | Reason |
|------|--------|
| Never show prize amount from WS alone | Backend could lie about prize amount |
| Seed always from on-chain event | WS seed could be fabricated |
| Show mismatch alert if WS ≠ chain | Detects compromised backend |
| `cancelDuel()` CTA after VRF timeout | User always has exit path |
| Do not block withdraw on verification state | `withdraw()` is always available |
| Never disable cancelDuel UI if status == timeout | Contract allows cancel after 100 blocks |
| `onError` callback on event watcher | Detect silent RPC failures, trigger fallback |

**Malicious WS server scenario:**
- Backend sends fake winner → frontend shows optimistic wrong result
- `DuelResolved` event arrives with real winner
- Hook detects mismatch → Sentry fatal alert + correct on-chain result shown
- User is informed; funds go to actual chain winner regardless

**Sentry integration (current implementation):**
```typescript
Sentry.captureMessage('Duel result mismatch: WS vs on-chain winner', {
  level: 'fatal',
  tags: { security: 'result-mismatch' },
  extra: { wsWinner, chainWinner: result.winner, duelId: duelId?.toString() },
});
```

---

## 9. Common Pitfalls

| Pitfall | Correct Approach |
|---------|-----------------|
| Using WS `seed` field for animation | Always use `seed` from `DuelResolved` event |
| Showing "You won X USDC" before chain event | Gate fund display on `state === "verified"` |
| Not cleaning up event watcher on unmount | `useWatchContractEvent` enabled flag handles cleanup |
| Comparing addresses with `===` (case mismatch) | `.toLowerCase()` both sides before comparing |
| `JSON.stringify(onChainSeed)` — throws on BigInt | Convert to string: `onChainSeed.toString()` |
| Treating Dice tiebreak as random | Bit 16 of seed is deterministic — same seed = same tiebreak always |
| Watching DuelResolved when duelId is undefined | Set `enabled: !!VAULT_ADDRESS && !!duelId` |
| Showing mismatch for null wsWinner | Only cross-validate if `wsWinner` is defined |
| Blocking game animation on verification | Run animation immediately on WS result; verify in parallel |
| Using `useCallback`/`useMemo` in hook | React Compiler active — manual memoization banned |
| Using `getLogs` without ABI types | Use `getContractEvents` for typed event fetching |
| Not passing `chainId` to watcher | Pin `chainId: CHAIN_ID` — never rely on connected chain |
| Ignoring `onError` on event watcher | Log to Sentry, trigger manual polling fallback |
| Assuming WS transport uses subscriptions | viem uses filter polling even on WS; Ronin may not support filters |
| `DuelResolved.duelId` as bytes32 | It is `uint256` — use `bigint` comparison, not hex string |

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

**Replay from seed:** Any user can recompute the game outcome from `seed` in the `DuelResolved` event. This is the verifiability guarantee — no trust required.

---

### Mid-Session Tab-Close Recovery

If the player closes the tab during VRF verification (PENDING or OPTIMISTIC state), they must be able to return and see their result.

**Persistence strategy:**
```tsx
// On state change → persist to sessionStorage
useEffect(() => {
  if (state !== 'pending') {
    sessionStorage.setItem(`duel:${duelId}`, JSON.stringify({
      duelId: duelId?.toString(), state, wsWinner,
      timestamp: Date.now()
    }));
  }
}, [state, duelId, wsWinner]);

// On mount → restore from sessionStorage
useEffect(() => {
  if (!duelId) return;
  const saved = sessionStorage.getItem(`duel:${duelId}`);
  if (saved) {
    const { state: savedState, wsWinner: savedWinner, timestamp } = JSON.parse(saved);
    if (Date.now() - timestamp < 60_000) { // 1 minute max staleness
      // Restore and immediately query chain for DuelResolved
    } else {
      sessionStorage.removeItem(`duel:${duelId}`);
    }
  }
}, [duelId]);
```

**On restore:** If status was PENDING or OPTIMISTIC, immediately query the chain for `DuelResolved` event via `getContractEvents` with the `duelId` filter. The VRF may have resolved while the tab was closed.

**Cleanup:** Remove sessionStorage entry when status reaches VERIFIED or TIMEOUT.

---

### Discrepancy Reporting (Observability)

The MISMATCH state is a **high-severity security event**. It means the WebSocket reported a different winner than the on-chain result.

**Required actions on MISMATCH:**
1. `Sentry.captureMessage('Duel result mismatch: WS vs on-chain winner', { level: 'fatal', tags: { security: 'result-mismatch' }, extra: { wsWinner, chainWinner, duelId } })`
2. UI shows the **chain result** (always authoritative) with a warning banner
3. Never show the WS result to the player if it conflicts with the chain

**Anti-pattern:** Showing MISMATCH as a user error ("something went wrong, try again"). This is an operator/infrastructure issue that needs investigation.

---

### Block Confirmation Counter (VERIFIED → FINALIZED)

The VERIFIED state means the DuelResolved event was seen. FINALIZED means N block confirmations have passed (default: 3).

**Implementation:**
```tsx
const { data: currentBlock } = useBlockNumber({ watch: true, chainId: CHAIN_ID });

useEffect(() => {
  if (state === 'verified' && resolvedAtBlock && currentBlock) {
    const confirmations = Number(currentBlock - resolvedAtBlock);
    if (confirmations >= REQUIRED_CONFIRMATIONS) {
      transition('finalized');
      sessionStorage.removeItem(`duel:${duelId}`);
    }
  }
}, [currentBlock, state, resolvedAtBlock]);
```

**Display:** Show "Confirmado (N/3)" counter during VERIFIED state. Players understand this as "your result is being cemented on the blockchain."

---

## 11. Replay Data Model

Every resolved duel produces a self-contained replay record that anyone can verify independently.

### Schema

```typescript
// packages/shared/types/replay.ts
export interface DuelReplay {
  duelId: bigint;                // uint256 — indexed in DuelResolved
  gameType: number;              // 0=CoinFlip, 1=Dice, 2=HigherLower
  players: [Address, Address];   // [player1, player2] from DuelCreated
  seed: bigint;                  // raw VRF output (uint256)
  blockNumber: bigint;           // block where DuelResolved was emitted
  txHash: `0x${string}`;        // transaction hash of resolution
  winner: Address;               // on-chain winner
  prize: bigint;                 // net prize in USDC (6 decimals)
  fee: bigint;                   // fee collected (6 decimals)
  timestamp: number;             // block timestamp (unix seconds)
}
```

### Fetching Historical Events with getContractEvents

Use viem's typed `getContractEvents` instead of raw `getLogs`. Ronin RPC limits to **200 blocks per call**:

```typescript
const RONIN_LOG_CHUNK = 200n;

async function fetchDuelHistory(
  client: PublicClient,
  fromBlock: bigint,
  toBlock: bigint,
): Promise<DuelReplay[]> {
  const allLogs = [];
  for (let start = fromBlock; start <= toBlock; start += RONIN_LOG_CHUNK) {
    const end = start + RONIN_LOG_CHUNK - 1n > toBlock
      ? toBlock : start + RONIN_LOG_CHUNK - 1n;

    const logs = await client.getContractEvents({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      eventName: "DuelResolved",
      fromBlock: start,
      toBlock: end,
    });
    allLogs.push(...logs);

    // Respect Ronin HTTP rate limit (100 req/s)
    if (toBlock - fromBlock > 10_000n) {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  return allLogs.map(mapLogToReplay);
}
```

Full chunked implementation with rate limiting: [references/replay-fairness.md](references/replay-fairness.md)

### Deterministic Reconstruction

Given `seed` + `gameType`, anyone can reproduce the outcome with `interpretSeed()` (section 3). This is the core verifiability guarantee — no trust in backend or frontend required.

### Storage Options

| Option | Use case | Trade-off |
|--------|----------|-----------|
| The Graph subgraph | Production history page, pagination | Requires subgraph deployment + indexing lag |
| Local DB (SQLite/Postgres) | Backend worker indexing | Self-hosted, immediate, needs sync logic |
| On-demand `getContractEvents` | Standalone `/verify` page | No infra needed, slow for large ranges |

Full implementation details: [references/replay-fairness.md](references/replay-fairness.md)

---

## 12. Fairness Disclosure UX

Fairness verification is a **CORE trust feature** — not optional. Players must be able to independently verify any duel result on-chain.

### Post-Duel "Verify on Ronin Explorer" Link

Every duel result screen MUST include:

```tsx
// After DuelResolved event received (state === "verified")
<a
  href={`https://explorer.roninchain.com/tx/${txHash}`}
  target="_blank"
  rel="noopener noreferrer"
  className="text-sm text-muted-foreground underline"
>
  Verificar en Ronin Explorer
</a>
```

Additionally show the VRF transaction hash truncated with a copy button:

```tsx
<span className="font-mono text-xs">
  {txHash.slice(0, 10)}...{txHash.slice(-8)}
</span>
<CopyButton value={txHash} />
```

### Standalone `/verify` Page

A public page where anyone can verify any duel result:

1. User enters `duelId` (or arrives via `/verify?duel=0x...` deep link)
2. Page fetches `DuelResolved` event by duelId filter via `getContractEvents`
3. Displays: seed, gameType, both players, prize, fee, txHash
4. Runs `interpretSeed(gameType, seed)` client-side — shows computed winner + game details
5. Shows "Verify on Ronin Explorer" link to the resolution tx
6. Result is fully reproducible — page works without authentication

### Anti-Patterns

| Anti-pattern | Correct approach |
|-------------|-----------------|
| Only showing results from WebSocket | Always link to on-chain tx as source of truth |
| Hiding VRF seed from players | Display seed and explain it determines the outcome |
| No way to verify past duels | `/verify` page with duelId lookup |
| Requiring login to verify results | Verification page is public — no auth needed |
| "Trust us" without proof | Every result links to explorer tx + shows reproducible seed |

### Shareable Result Links

After every duel, generate a shareable link: `/verify?duel={duelId}`. This lets players share proof of their wins on social media with independently verifiable on-chain data.

Full UX specifications and component structure: [references/replay-fairness.md](references/replay-fairness.md)

---

## 13. Reference Map

| Reference | When to read |
|-----------|-------------|
| `docs/GAMES.md` | Exact seed formulas per game type |
| `docs/SECURITY.md` §Trust Model | Backend trust boundaries |
| `apps/web/src/duels/hooks/useDuelResultVerification.ts` | Current hook implementation |
| `apps/web/src/contracts/vault-abi.ts` | Deployed DuelResolved ABI (source of truth) |
| `frontend-web3` skill §6 | `useWatchContractEvent` setup |
| `add-game` skill | Full game plugin structure |
| `framer-motion-game-animations` skill | Animation components tied to seed |
| `references/hook-implementation.md` | Extended hook pattern with race conditions |
| `references/replay-fairness.md` | Replay data model details, `/verify` page spec, subgraph schema |
