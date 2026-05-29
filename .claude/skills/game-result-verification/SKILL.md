---
# Verified: 2026-05-29 — viem 2.51.3 (project pin ^2.51.3), wagmi v2.x, React 19.2. Ronin L2 hardfork completed 2026-05-12 (block 55,577,490). Skynet RPC SUNSET → use Alchemy/Chainstack/dRPC. Added: parseEventLogs for batch receipt decoding, wagmi#3883 mitigation (poll:true), getContractEvents blockTag safe/finalized support, DuelResolved gameType factual fix.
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
Pending tx       →  likely      (tx in mempool, ~1s pre-L2 / ~200ms post-L2)
DuelResolved log →  verified    (on-chain, ~6s pre-L2 / ~400ms post-L2)
'safe' blockTag  →  finalized   (~12s post-L2 hardfork — preferred over raw block counts)
```

> **Post-L2 (2026-05-12)**: block time is `2s` deployed (OP Stack default; 100-200ms is the
> marketing target, not the live cadence). Counting raw L2 block confirmations (e.g. "3 blocks"
> ≈ 6s) offers no real finality guarantee — on an OP Stack L2, finality comes from L1
> settlement, not L2 block depth. Use viem `blockTag: 'safe' | 'finalized'` for the FINALIZED
> transition instead. See `on-chain-event-listener` skill for the full L2 finality model.

**Rules:**
- Show game animation on WS result (good UX)
- Show "You won X USDC" **only after** `DuelResolved` event confirmed
- Seed ALWAYS from on-chain event — NEVER from WS payload
- Backend is a "trusted facilitator" — if it lies, chain catches it
- Post-L2: gate fund-sensitive UI (withdraw enable, balance update) on `'safe'` blockTag, not raw block count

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
| `pollingInterval` | `number` | config default | Pre-L2: `4_000` (4s). Post-L2 (2026-05-12): Ronin block is `2s` deployed (OP Stack default; the 100-200ms marketing target is not the live cadence). 4s polling adds up to ~4s result latency; use `500-1000` for snappier detection, or omit and inherit the client default |
| `strict` | `boolean` | `false` | `true` — reject logs that don't match ABI |
| `syncConnectedChain` | `boolean` | config default | `false` — we pin `chainId` explicitly |
| `batch` | `boolean` | `true` | Keep `true` — onLogs receives an array; iterate to find matching `duelId` |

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

`useWatchContractEvent` can silently miss events when combined with other watched hooks
([wagmi#3883](https://github.com/wevm/wagmi/issues/3883) — closed as not planned; no official fix).
**Primary mitigation**: pass `poll: true` to `useWatchContractEvent` to force `eth_getLogs`
polling instead of relying on `eth_getFilterChanges` (which fails with "filter not found" when
multiple watch hooks compete). Secondary: add a 10s `getContractEvents` safety net — code in
[references/hook-implementation.md §4](references/hook-implementation.md).

`getContractEvents` accepts `blockTag: 'safe' | 'finalized'` as `fromBlock`/`toBlock` — use
`fromBlock: 'safe'` in the fallback query to avoid re-org surprises on Ronin L2.

### 6.2 React 19 Suspense — Not Applicable

`useWatchContractEvent` is a side-effect subscription, not a data-fetching hook. It does NOT
suspend (unlike `useReadContract` with `query.suspense: true`). Wrapping the verifier in a
`<Suspense>` boundary will NOT pause render until an event arrives.

**Pattern**: render the component eagerly; conditionally render result UI based on `state`.
For initial historical lookup (e.g. `/verify` page), use `useReadContract` or a Server
Component with `getContractEvents` — those CAN integrate with Suspense.

---

## 7. DuelResolved Event ABI Reference

```typescript
// apps/web/src/contracts/vault-abi.ts — verified against deployed contract
{
  name: "DuelResolved", type: "event",
  inputs: [
    { name: "duelId",   type: "uint256", indexed: true  },  // NOT bytes32
    { name: "winner",   type: "address", indexed: true  },
    { name: "seed",     type: "uint256", indexed: false },  // NOT randomSeed — raw VRF output
    { name: "gameType", type: "uint8",   indexed: false },  // 0=CoinFlip, 1=Dice, 2=HigherLower
    { name: "prize",    type: "uint256", indexed: false },  // net prize, USDC 6dec
    { name: "fee",      type: "uint256", indexed: false },  // collected fee, USDC 6dec
  ],
}
```

`gameType` is emitted in the event — no need to correlate with `DuelCreated` for the
verification path. For replay UI (player addresses only), pair with `DuelCreated(duelId, player1,
player2, gameType, tier, amount)`. Source of truth: `apps/web/src/contracts/vault-abi.ts`.

**Decoding utilities:**
- `getContractEvents` / `useWatchContractEvent` — args already decoded, no manual decode needed.
- `parseEventLogs({ abi, logs: receipt.logs })` — bulk decode all events from a receipt at once; preferred over a manual `decodeEventLog` loop. Returns `eventName` + typed `args` per entry.
- `decodeEventLog` — single log decode; use only when you have a raw `Log` without ABI context.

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
| Decoding receipt logs manually with `decodeEventLog` in a loop | Use `parseEventLogs({ abi, logs: receipt.logs })` for bulk batch decoding |
| Not passing `chainId` to watcher | Pin `chainId: CHAIN_ID` — never rely on connected chain |
| Ignoring `onError` on event watcher | Log to Sentry, trigger manual polling fallback |
| Assuming WS transport uses subscriptions | viem uses filter polling even on WS; Ronin may not support filters |
| `DuelResolved.duelId` as bytes32 | It is `uint256` — use `bigint` comparison, not hex string |

---

## 10. Verification for Each Game Type

Always derive `details` from `interpretSeed(gameType, onChainSeed)` (§3) — never from WS.
Animations trigger only after the seed is available; same seed = identical replay.

| Game | `details` shape | Animation |
|------|-----------------|-----------|
| CoinFlip | `{ result: "HEADS" \| "TAILS" }` | Coin spins, lands on result |
| Dice | `{ p1Roll: 1-6, p2Roll: 1-6 }` | Both dice roll, stop at seed values |
| HigherLower | `{ p1Value: 1-100, p2Value: 1-100 }` | Numbers count up, highlight higher |

**Replay guarantee**: any user can recompute the outcome from `seed` in `DuelResolved` —
no backend trust required. Animation patterns: see `framer-motion-game-animations` skill.

> Tab-close recovery (sessionStorage persist + rehydrate + chain re-query): [references/hook-implementation.md §6](references/hook-implementation.md)
> MISMATCH observability (Sentry fatal, chain result authoritative, anti-patterns): §8 above + [references/hook-implementation.md §4](references/hook-implementation.md)
> VERIFIED → FINALIZED via `blockTag: 'safe'` (no raw block counting): [references/hook-implementation.md §5](references/hook-implementation.md)

---

## 11. Replay Data Model & Fairness Disclosure

Every resolved duel must be independently verifiable. Given `seed` + `gameType` from the
`DuelResolved` event, anyone can reproduce the outcome via `interpretSeed()` — this is the
core trust guarantee.

**Required UI surfaces:**
- Result card link: `https://explorer.roninchain.com/tx/{txHash}` (Ronin Explorer)
- Truncated tx hash with copy button on every result screen
- Standalone `/verify?duel={duelId}` public page (no auth) — recomputes outcome from seed
- Shareable link `/verify?duel={duelId}` for social proof

**Fetching history (`getContractEvents`)**: Ronin RPC limits to **200 blocks per call** —
chunk loops are mandatory. Storage options: The Graph subgraph (prod), worker-indexed DB, or
on-demand client fetch (small ranges).

**Anti-patterns**: hiding VRF seed, requiring auth to verify, showing only WS results without
on-chain link, "trust us" with no proof.

> Full schema (`DuelReplay`), chunked `getContractEvents` loop, subgraph schema, `/verify`
> page component spec, and a11y/SEO details: [references/replay-fairness.md](references/replay-fairness.md).
> Worker-side indexing: see `subgraph-indexing` and `duel-state-recovery` skills.

---

## 12. Ronin VRF — Crypto Model & Formal Invariants

### How the seed is generated (not guessable, not manipulable)

Ronin VRF uses a **public-key VRF** (elliptic curve). The `randomSeed` (`uint256`) delivered to
`_fulfillRandomSeed(reqHash, randomSeed)` is derived from the **`gamma` field** of the oracle's
proof — a point on the elliptic curve generated from the oracle's secret key. Crucially:

- It is **NOT influenced by the request data** (`reqHash`, duelId, block hash, etc.)
- The coordinator verifies the cryptographic proof before calling the consumer; if proof is
  invalid, the callback never fires
- Anyone can independently verify: given the oracle's public key + proof + `reqHash`, the
  `randomSeed` is deterministically reproducible → provable fairness for players

Source: [docs.roninchain.com/developers/tools/vrf](https://docs.roninchain.com/developers/tools/vrf)

### Seed flow through CryptoDuels (no transformation)

```
VRF coordinator
  └─ rawFulfillRandomSeed(reqHash, randomSeed)
       └─ CryptoDuelsVault._fulfillRandomSeed(reqHash, randomSeed)
            ├─ GameResolver.resolve(gameType, randomSeed)  ← pure bit-shift + modulo
            └─ emit DuelResolved(duelId, winner, randomSeed, ...)
                                              ^^^^^^^^^^^
                                              raw VRF seed — no keccak256, no mixing
```

`GameResolver` applies bit-shift + modulo directly: `seed % 2`, `(seed >> 8) % 6`, etc.
**CryptoDuels does NOT hash or transform the seed** — the `seed` in `DuelResolved` is the exact
`uint256` from the VRF coordinator. Frontend `interpretSeed()` (§3) mirrors this exactly.

### 5 formal invariants

| # | Invariant | Enforced by |
|---|-----------|-------------|
| **I-1** | **Determinism**: `interpretSeed(gameType, seed)` is pure — identical inputs always produce identical outputs | `GameResolver` is pure Solidity + TS mirror |
| **I-2** | **Source-of-truth**: `seed` comes exclusively from the `DuelResolved` on-chain log — never from WS | Hook design: seed only set from `log.args.seed` |
| **I-3** | **VRF-only fulfillment**: `_fulfillRandomSeed` is callable only by `vrfCoordinator` | `VRFConsumer.rawFulfillRandomSeed` reverts if `msg.sender != vrfCoordinator` |
| **I-4** | **Idempotency**: late VRF callback (`status != ACTIVE`) is a safe no-op — emits `LateVrfCallback`, never double-resolves | Vault lines 245-252: early return + `delete vrfRequestToDuelId[reqHash]` |
| **I-5** | **No transformation**: `seed` in `DuelResolved` equals the raw `randomSeed` from the coordinator — no keccak256, no salting | Vault line 266: `emit DuelResolved(..., randomSeed, ...)` |

### LateVrfCallback event

`event LateVrfCallback(uint256 indexed duelId, bytes32 indexed reqHash, DuelStatus status)`

Emitted when the VRF coordinator calls back for a duel that was already CANCELLED or RESOLVED
(e.g., emergency-cancelled while VRF was in flight). The `/verify` page and monitoring should
distinguish this from a normal resolution — it explains why a duelId has no `DuelResolved` event.

---

## 13. VRF Coordinator Event & RPC Infrastructure

**`RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed)`** — emitted by the VRF coordinator BEFORE `DuelResolved`. Mainnet: `0x16a62a921e7fec5bf867ff5c805b662db757b778`. Saigon: `0xa60c1e07fa030e4b49eb54950adb298ab94dd312`. Source: `contracts/contracts/test/TestnetVRFCoordinator.sol:57`.

- Watch this event during the PENDING window to show "VRF en proceso..." progress UI.
- Do NOT use its `randomSeed` to compute the winner — use `seed` from `DuelResolved` (vault applies it via GameResolver).
- Sibling skill `e2e-testing-patterns/references/duel-lifecycle-e2e.md` aligned with this name during the Q2 2026 refresh.

**Skynet RPC sunset (2026):** For verification reads (`getContractEvents`, `readContract`), use Alchemy (300M CU free), Chainstack (3M req/month free, WS+archive), or dRPC (decentralized, generous free tier). All support chain ID `2020` (mainnet) / `202601` (Saigon L2). If primary RPC fails, retry on secondary before showing "verificación pendiente".

---

## 14. Reference Map

| Reference | When to read |
|-----------|-------------|
| `docs/GAMES.md` | Exact seed formulas per game type |
| `docs/SECURITY.md` §Trust Model | Backend trust boundaries |
| `apps/web/src/duels/hooks/useDuelResultVerification.ts` | Current hook implementation |
| `apps/web/src/contracts/vault-abi.ts` | Deployed DuelResolved ABI (source of truth) |
| `frontend-web3` skill §6 | `useWatchContractEvent` setup (also: `poll: true` for wagmi#3883) |
| `add-game` skill | Full game plugin structure |
| `framer-motion-game-animations` skill | Animation components tied to seed |
| `references/hook-implementation.md` | Extended hook pattern: race conditions, polling fallback, finalized state, tab-close recovery |
| `references/replay-fairness.md` | Replay data model details, `/verify` page spec, subgraph schema |
| `on-chain-event-listener` skill §Finalidad | Post-L2 `safe`/`finalized` block tag model |
| `commit-reveal-games` skill | L2 hardfork timeline + post-MVP commit-reveal alternative |
| [docs.roninchain.com/developers/tools/vrf](https://docs.roninchain.com/developers/tools/vrf) | Ronin VRF crypto model: gamma field, proof verification, coordinator flow |
| `contracts/contracts/CryptoDuelsVault.sol` lines 242-267 | `_fulfillRandomSeed` + `LateVrfCallback` idempotency guard |
| `contracts/contracts/GameResolver.sol` | Bit-shift + modulo seed resolution (mirrors `interpretSeed()`) |
