# Domain State Machines — CryptoDuels

> Full TypeScript definitions, guards, side effects, and anti-patterns for the 3 domain-specific
> state machines. Summary in parent SKILL.md.

---

## 1. On-Chain Verification State Machine

Tracks result trust level from WS notification through chain finality. Lives in the frontend
(`apps/web/src/duels/verification/`).

### Type Definitions

```typescript
// packages/shared/src/verification-status.ts

export const VERIFICATION_STATES = [
  'pending',       // duel matched, VRF in flight (~6s)
  'optimistic',    // WS result arrived, animation playing
  'verified',      // DuelResolved event received on-chain
  'finalized',     // N block confirmations passed (default: 3)
  'discrepancy',   // WS winner !== chain winner — CRITICAL
  'timeout',       // no DuelResolved after VRF_TIMEOUT_MS
] as const;

export type VerificationState = typeof VERIFICATION_STATES[number];

export const VERIFICATION_TRANSITIONS: Record<VerificationState, VerificationState[]> = {
  pending:      ['optimistic', 'verified', 'timeout'],
  optimistic:   ['verified', 'discrepancy', 'timeout'],
  verified:     ['finalized'],
  finalized:    [],  // terminal
  discrepancy:  [],  // terminal — requires manual investigation
  timeout:      [],  // terminal — user can call cancelDuel
};
```

### Guard Functions

```typescript
export const verificationGuards = {
  /** WS result arrived — move to optimistic */
  canGoOptimistic(ctx: { wsResult: WsResult | null }): boolean {
    return ctx.wsResult !== null;
  },

  /** DuelResolved event matches the active duelId */
  canGoVerified(ctx: { duelId: bigint; eventDuelId: bigint; eventBlock: bigint }): boolean {
    return ctx.duelId === ctx.eventDuelId && ctx.eventBlock > 0n;
  },

  /** Enough block confirmations for finality */
  canGoFinalized(ctx: { resolvedAtBlock: bigint; currentBlock: bigint; requiredConfirmations: number }): boolean {
    return Number(ctx.currentBlock - ctx.resolvedAtBlock) >= ctx.requiredConfirmations;
  },

  /** WS and chain disagree on winner */
  isDiscrepancy(ctx: { wsWinner: string | null; chainWinner: string }): boolean {
    if (!ctx.wsWinner) return false;
    return ctx.wsWinner.toLowerCase() !== ctx.chainWinner.toLowerCase();
  },

  /** VRF took too long — allow cancel */
  isTimeout(ctx: { waitingSinceMs: number; vrfTimeoutMs: number }): boolean {
    return Date.now() - ctx.waitingSinceMs > ctx.vrfTimeoutMs;
  },
} as const;
```

### Side Effects

```typescript
const VERIFICATION_SIDE_EFFECTS: Record<string, (ctx: VerificationContext) => void> = {
  'pending_optimistic': (ctx) => {
    // Start game animation immediately (good UX)
    ctx.startAnimation(ctx.wsResult!);
  },

  'optimistic_verified': (ctx) => {
    // Cross-validate WS vs chain; show verified badge
    ctx.showVerifiedBadge();
    ctx.updateBalanceDisplay(ctx.chainPrize);
  },

  'optimistic_discrepancy': (ctx) => {
    // CRITICAL: alert + show chain result (always authoritative)
    errorReport.captureMessage('GAME_RESULT_DISCREPANCY', {
      level: 'fatal',
      extra: {
        duelId: ctx.duelId.toString(),
        wsWinner: ctx.wsWinner,
        chainWinner: ctx.chainWinner,
        seed: ctx.seed.toString(),
        blockNumber: ctx.blockNumber.toString(),
      },
    });
    ctx.showChainResult(); // override WS result in UI
  },

  'verified_finalized': (ctx) => {
    // Cleanup session storage, enable withdraw CTA
    sessionStorage.removeItem(`duel:${ctx.duelId}`);
    ctx.enableWithdraw();
  },

  'pending_timeout': (ctx) => {
    // Show cancelDuel CTA — user's exit path
    ctx.showCancelDuelCTA();
  },
};
```

### Anti-Patterns

| Anti-pattern | Correct approach |
|---|---|
| Showing prize from WS `optimistic` state | Gate on `verified` — chain is truth |
| Treating `discrepancy` as user error | It's operator/infra issue — error tracking fatal |
| No timeout → user stuck forever | Always set VRF_TIMEOUT_MS (30s) |
| Skipping `finalized` — trusting single block | Wait 3 confirmations on Ronin |
| Comparing addresses with `===` | `.toLowerCase()` both sides |

---

## 2. Commit-Reveal State Machine (Post-MVP)

For 2-phase games where players choose (RPS). Lives across frontend
(`apps/web/src/games/commit-reveal/`) and contract (`CommitRevealResolver.sol`).

### Type Definitions

```typescript
// packages/shared/src/commit-reveal-status.ts

export const COMMIT_REVEAL_STATES = [
  'idle',              // no active commit-reveal duel
  'selecting',         // player choosing (Rock/Paper/Scissors)
  'committing',        // commit tx in flight
  'committed',         // my commit confirmed on-chain
  'waiting-opponent',  // waiting for opponent's commit
  'revealing',         // both committed, reveal tx in flight
  'revealed',          // my reveal confirmed, waiting opponent's reveal
  'resolving',         // both revealed, contract resolving
  'resolved',          // winner determined
  'commit-timeout',    // opponent never committed → refund both
  'reveal-timeout',    // opponent never revealed → I win by timeout
  'salt-lost',         // can't reveal (salt missing) → I lose by timeout
] as const;

export type CommitRevealState = typeof COMMIT_REVEAL_STATES[number];

export const COMMIT_REVEAL_TRANSITIONS: Record<CommitRevealState, CommitRevealState[]> = {
  'idle':              ['selecting'],
  'selecting':         ['committing'],
  'committing':        ['committed'],          // tx confirmed
  'committed':         ['waiting-opponent'],
  'waiting-opponent':  ['revealing', 'commit-timeout'],
  'revealing':         ['revealed', 'salt-lost'],
  'revealed':          ['resolving', 'reveal-timeout'],
  'resolving':         ['resolved'],
  'resolved':          [],  // terminal
  'commit-timeout':    [],  // terminal — refund
  'reveal-timeout':    [],  // terminal — I win
  'salt-lost':         [],  // terminal — I lose
};
```

### Guard Functions

```typescript
export const commitRevealGuards = {
  /** Player made a choice (0-2 for RPS) */
  hasValidChoice(ctx: { choice: number | null; maxChoice: number }): boolean {
    return ctx.choice !== null && ctx.choice >= 0 && ctx.choice <= ctx.maxChoice;
  },

  /** Commit tx was confirmed on-chain */
  commitConfirmed(ctx: { commitTxHash: string | null; confirmed: boolean }): boolean {
    return ctx.commitTxHash !== null && ctx.confirmed;
  },

  /** Both players committed — BothCommitted event received */
  bothCommitted(ctx: { p1Committed: boolean; p2Committed: boolean }): boolean {
    return ctx.p1Committed && ctx.p2Committed;
  },

  /** Salt exists in localStorage — can reveal */
  hasSalt(ctx: { duelId: string }): boolean {
    return localStorage.getItem(`cr-salt-${ctx.duelId}`) !== null;
  },

  /** Commit deadline passed, opponent never committed */
  commitTimedOut(ctx: { createdAtBlock: bigint; currentBlock: bigint; commitDeadlineBlocks: bigint }): boolean {
    return ctx.currentBlock > ctx.createdAtBlock + ctx.commitDeadlineBlocks;
  },

  /** Reveal deadline passed, opponent never revealed */
  revealTimedOut(ctx: { revealDeadlineBlock: bigint; currentBlock: bigint }): boolean {
    return ctx.currentBlock > ctx.revealDeadlineBlock;
  },

  /** Hash(duelId, choice, salt) matches stored commitment */
  commitmentMatches(ctx: { duelId: bigint; choice: number; salt: `0x${string}`; storedHash: `0x${string}` }): boolean {
    const computed = keccak256(encodePacked(
      ['uint256', 'uint8', 'bytes32'],
      [ctx.duelId, ctx.choice, ctx.salt],
    ));
    return computed === ctx.storedHash;
  },
} as const;
```

### Side Effects

```typescript
const COMMIT_REVEAL_SIDE_EFFECTS: Record<string, (ctx: CommitRevealContext) => void> = {
  'selecting_committing': (ctx) => {
    // Generate salt, persist to localStorage BEFORE sending tx
    const salt = generateSalt();
    saveSalt(ctx.duelId, salt);
    ctx.salt = salt;
  },

  'committed_waiting-opponent': (ctx) => {
    // Notify via WS: "I committed"
    ctx.ws.send(JSON.stringify({ type: 'commit:submit', duelId: ctx.duelId, txHash: ctx.commitTxHash }));
  },

  'waiting-opponent_revealing': (ctx) => {
    // BothCommitted event received — start reveal countdown
    ctx.startRevealCountdown(ctx.revealDeadlineBlock);
  },

  'waiting-opponent_commit-timeout': (ctx) => {
    // Show "Opponent didn't choose" + claimCommitTimeout CTA
    ctx.showCommitTimeoutCTA();
  },

  'revealing_salt-lost': (ctx) => {
    // CRITICAL: salt missing — player will lose by timeout
    errorReport.captureMessage('COMMIT_REVEAL_SALT_LOST', {
      level: 'error',
      extra: { duelId: ctx.duelId },
    });
    ctx.showSaltRecoveryUI(); // "Import recovery key" input
  },

  'revealed_reveal-timeout': (ctx) => {
    // Opponent didn't reveal — show claimTimeout CTA
    ctx.showRevealTimeoutCTA();
  },

  'resolving_resolved': (ctx) => {
    // Cleanup salt from localStorage
    clearSalt(ctx.duelId);
    ctx.showResultAnimation();
  },
};
```

### Anti-Patterns

| Anti-pattern | Correct approach |
|---|---|
| Salt from `Math.random()` | Use `crypto.getRandomValues(32 bytes)` — 3 choices are trivially brute-forceable |
| Omitting `duelId` from commitment hash | Enables replay attacks across duels |
| Revealing before both committed | Contract reverts; waste gas |
| No commit-phase timeout | Player A stuck forever if B never commits |
| Silently losing salt → "You lost" | Show recovery key import UI + explain what happened |
| Backend knows player choices | Backend only relays on-chain events — NEVER sees choices |

---

## 3. Matchmaking Queue Lifecycle

Tracks a player's journey from lobby to active duel. Lives in both backend
(`apps/worker/src/matchmaking/`) and frontend (`apps/web/src/lobby/`).

### Type Definitions

```typescript
// packages/shared/src/matchmaking-status.ts

export const MATCHMAKING_STATES = [
  'idle',            // in lobby, not queued
  'joining',         // join request sent (optimistic UI)
  'queued',          // confirmed in queue (WS ack or Redis confirm)
  'matched',         // pair found, creating duel
  'creating-duel',   // operator tx in flight
  'in-duel',         // duel active on-chain
  'leaving',         // leave request sent
  'disconnected',    // WS dropped
  'grace-period',    // disconnected but timer running (5s default)
  'restored',        // reconnected within grace period
  'removed',         // removed after grace period expired
  'queue-timeout',   // waited too long, no opponent found
  'join-failed',     // join rejected (balance, inDuel, queue full)
] as const;

export type MatchmakingState = typeof MATCHMAKING_STATES[number];

export const MATCHMAKING_TRANSITIONS: Record<MatchmakingState, MatchmakingState[]> = {
  'idle':            ['joining'],
  'joining':         ['queued', 'join-failed'],       // optimistic → confirmed or rejected
  'queued':          ['matched', 'leaving', 'disconnected', 'queue-timeout'],
  'matched':         ['creating-duel'],
  'creating-duel':   ['in-duel', 'queued'],           // success or rollback re-queue
  'in-duel':         ['idle'],                        // duel resolved/cancelled → back to lobby
  'leaving':         ['idle'],
  'disconnected':    ['grace-period'],
  'grace-period':    ['restored', 'removed'],
  'restored':        ['queued'],                      // back to queued state
  'removed':         ['idle'],                        // must re-join manually
  'queue-timeout':   ['idle'],                        // terminal for this attempt
  'join-failed':     ['idle'],                        // terminal for this attempt
};
```

### Guard Functions

```typescript
export const matchmakingGuards = {
  /** Player has enough deposited balance for the tier */
  hasBalance(ctx: { balance: bigint; tierAmount: bigint }): boolean {
    return ctx.balance >= ctx.tierAmount;
  },

  /** Player is not already in a duel (on-chain check) */
  notInDuel(ctx: { inDuel: boolean }): boolean {
    return !ctx.inDuel;
  },

  /** Player is not already in any queue */
  notInQueue(ctx: { currentQueue: string | null }): boolean {
    return ctx.currentQueue === null;
  },

  /** Tier is active and valid */
  validTier(ctx: { tierId: number; activeTiers: number[] }): boolean {
    return ctx.activeTiers.includes(ctx.tierId);
  },

  /** Queue is not full */
  queueNotFull(ctx: { queueDepth: number; maxQueueSize: number }): boolean {
    return ctx.queueDepth < ctx.maxQueueSize;
  },

  /** Reconnected within grace period */
  withinGracePeriod(ctx: { disconnectedAtMs: number; gracePeriodMs: number }): boolean {
    return Date.now() - ctx.disconnectedAtMs < ctx.gracePeriodMs;
  },

  /** Wait time exceeded tier-specific timeout */
  queueTimedOut(ctx: { joinedAtMs: number; timeoutMs: number }): boolean {
    return Date.now() - ctx.joinedAtMs > ctx.timeoutMs;
  },
} as const;
```

### Side Effects

```typescript
// Backend (worker) side effects
const MATCHMAKING_BACKEND_EFFECTS: Record<string, (ctx: MatchmakingContext) => Promise<void>> = {
  'idle_joining': async (ctx) => {
    // Validate guards: balance, inDuel, tier, queue capacity
    // If all pass → ZADD to Redis sorted set
    await redis.zadd(ctx.queueKey, Date.now(), ctx.address);
    await redis.hset(`player:${ctx.address}:queue-info`, {
      gameType: ctx.gameType, tierUsdc: ctx.tierUsdc, joinedAt: Date.now(),
    });
  },

  'queued_matched': async (ctx) => {
    // Atomic ZPOPMIN via Lua — both players removed in one op
    // Acquire per-player locks for both
    // Double-check inDuel on-chain before createDuel
  },

  'creating-duel_queued': async (ctx) => {
    // ROLLBACK: createDuel tx failed → re-queue both players
    await requeue(redis, ctx.address, ctx.gameType, ctx.tierUsdc);
    ctx.ws.send(JSON.stringify({ type: 'MATCH_FAILED', reason: 'Duel creation failed, re-queued' }));
  },

  'disconnected_grace-period': async (ctx) => {
    // Start grace timer — do NOT remove from Redis yet
    ctx.startGraceTimer(ctx.address, ctx.gracePeriodMs);
  },

  'grace-period_removed': async (ctx) => {
    // Grace expired — ZREM from queue + DEL queue-info
    await leaveQueue(redis, ctx.address);
  },

  'grace-period_restored': async (ctx) => {
    // Cancel grace timer, send QUEUE_RESTORED to reconnected WS
    ctx.cancelGraceTimer(ctx.address);
    ctx.ws.send(JSON.stringify({ type: 'QUEUE_RESTORED', gameType: ctx.gameType, tierUsdc: ctx.tierUsdc }));
  },
};

// Frontend side effects
const MATCHMAKING_FRONTEND_EFFECTS: Record<string, (ctx: FrontendMatchmakingCtx) => void> = {
  'idle_joining': (ctx) => {
    // Optimistic: show "Joining..." immediately before WS ack
    ctx.setOptimisticQueued(true);
  },

  'joining_join-failed': (ctx) => {
    // Rollback optimistic UI
    ctx.setOptimisticQueued(false);
    ctx.showError(ctx.failReason); // "Insufficient balance" / "Already in duel" / "Queue full"
  },

  'queued_matched': (ctx) => {
    // Show "Opponent found!" animation
    ctx.showMatchAnimation(ctx.opponentAddress);
  },

  'queued_queue-timeout': (ctx) => {
    // Show "No opponent found" + return to lobby
    ctx.showTimeoutMessage();
  },
};
```

### Anti-Patterns

| Anti-pattern | Correct approach |
|---|---|
| `ZRANGE` + `ZREM` (two commands) | Atomic `ZPOPMIN` or Lua script — prevents double-match |
| UI stays "joining" without timeout | Set 5s timeout on WS ack, rollback to `idle` if no response |
| No optimistic UI → laggy join | Move to `joining` immediately, rollback on `join-failed` |
| Grace period timer not cleared on reconnect | Always `clearTimeout` in `onPlayerReconnect` |
| Removing from queue before grace period | Disconnects are common — give 5s grace |
| No re-queue on `createDuel` failure | Both players lost from queue — ALWAYS rollback |
| Trusting frontend balance check alone | Always re-check on-chain balance in worker before `createDuel` |
| No queue depth limit | `ZCARD` check before `ZADD` — prevent DoS |

---

## Mermaid Diagrams

### Verification

```mermaid
stateDiagram-v2
  [*] --> pending : duel matched
  pending --> optimistic : WS result
  pending --> verified : chain event (WS late/lost)
  pending --> timeout : VRF_TIMEOUT_MS elapsed
  optimistic --> verified : DuelResolved event
  optimistic --> discrepancy : WS ≠ chain
  optimistic --> timeout : no chain event
  verified --> finalized : 3+ confirmations
  finalized --> [*]
  discrepancy --> [*]
  timeout --> [*]
```

### Commit-Reveal

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> selecting : duel starts
  selecting --> committing : choice made
  committing --> committed : tx confirmed
  committed --> waiting_opponent : stored on-chain
  waiting_opponent --> revealing : BothCommitted event
  waiting_opponent --> commit_timeout : COMMIT_DEADLINE_BLOCKS passed
  revealing --> revealed : reveal tx confirmed
  revealing --> salt_lost : salt missing from localStorage
  revealed --> resolving : opponent also revealed
  revealed --> reveal_timeout : REVEAL_DEADLINE_BLOCKS passed
  resolving --> resolved : DuelResolved event
  resolved --> [*]
  commit_timeout --> [*]
  reveal_timeout --> [*]
  salt_lost --> [*]
```

### Matchmaking Queue

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> joining : player clicks "Join"
  joining --> queued : WS ack
  joining --> join_failed : guard rejected
  queued --> matched : ZPOPMIN pair
  queued --> leaving : player clicks "Leave"
  queued --> disconnected : WS close
  queued --> queue_timeout : tier timeout elapsed
  matched --> creating_duel : operator submits tx
  creating_duel --> in_duel : DuelCreated event
  creating_duel --> queued : tx failed (rollback)
  in_duel --> idle : duel resolved/cancelled
  leaving --> idle
  disconnected --> grace_period : start timer
  grace_period --> restored : reconnect within 5s
  grace_period --> removed : timer expired
  restored --> queued
  removed --> idle
  queue_timeout --> idle
  join_failed --> idle
```
