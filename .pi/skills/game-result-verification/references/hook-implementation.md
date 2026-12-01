# Game Result Verification — Hook Implementation

Extended implementation patterns for `useDuelResultVerification` and `DuelResultVerifier`.
The current production hook lives at `apps/web/src/duels/hooks/useDuelResultVerification.ts`.
Load this file only when extending the hook (race conditions, polling fallback, finalized state).

> **State machine**: production is now a discriminated union — `pending | optimistic | verified | finalized | mismatch`
> with absorbing terminal states. The `TIMEOUT` state is delegated (not yet implemented).
> See SKILL.md §2 for the full diagram.

---

## 1. Baseline Hook Pattern

The production file at `apps/web/src/duels/hooks/useDuelResultVerification.ts` wires `extractAndVerifyDuelLog` (from `apps/web/src/duels/lib/duel-log-verifier.ts`), a `terminalRef` absorbing guard, the safe-head finality transition, and sessionStorage persistence/restore. Treat the repo file as source of truth. Do NOT add `useCallback`/`useMemo` (React Compiler is active and bans manual memoization).

**What the hook guarantees:**
- `useWatchContractEvent` listens for `DuelResolved` events at `VAULT_ADDRESS` with `chainId` pinning and a per-duel `enabled` guard
- Log scanning cross-validates winner via `.toLowerCase()` case-insensitive comparison against the WS winner
- A pure verifier function (`extractAndVerifyDuelLog`) handles skip-not-throw with structured reasons (`missing-args`, `partial-decode`, `unrelated-duel`)
- A `useRef` absorbing guard makes `verified`/`finalized`/`mismatch` monotonic — replays cannot downgrade a `mismatch` back to `verified`
- `markOptimistic()` is effective only from `pending`

---

## 2. Result Verifier UI Component

The `useDuelResultVerification` hook returns `{ state, markOptimistic }`. Consumer components in `apps/web/src/duels/` render result UI based on `state.kind`: `pending` shows a resolver spinner, `optimistic` shows a game animation, `verified`/`finalized` show the prize with a chain-verified badge, and `mismatch` shows a warning. Prize is displayed only from `state.kind` in `verified`/`finalized`/`mismatch` (never from WS alone). ARIA: use `role="status" aria-live="polite"` for result updates, `role="alert"` for mismatch/timeout. Pattern for auto-`markOptimistic`: call on mount when `wsWinner` is present and state is `pending`.

**What the component guarantees:**
- Prize amount is displayed only when `state.kind` is `verified`, `finalized`, or `mismatch` — never from WS alone
- The wrapper uses `role="status" aria-live="polite"` for screen reader announcements
- Mismatch state uses `role="alert"` for urgent announcement
- Timeout CTA uses `onCancelDuel` callback (gated on timeout state)

---

## 3. Race Condition: Event Arrives Before WS

The `useDuelResultVerification` hook handles WS-first ordering (optimistic → verified). For the inverse order where `DuelResolved` arrives before the WS message, the separate hook `useDuelOnChainResolver` (at `apps/web/src/duels/hooks/useDuelOnChainResolver.ts`) provides a polling fallback that reads the `DuelResolved` event directly via `getContractEvents` — it does not depend on WS delivery.

**What this pattern guarantees:**
- `useDuelOnChainResolver` polls for the on-chain event independently of WS
- Both hooks are used in the duel resolution flow (consumer wires both)
- The on-chain event is the sole truth source — WS is advisory only

---

## 4. Manual Polling Fallback (wagmi#3883)

`useWatchContractEvent` can silently miss events when combined with other watched hooks (known issue: wagmi#3883). A 10-second fallback polls `getContractEvents` directly on the `DuelResolved` event, scoped to the current `duelId` and `VAULT_ADDRESS`.

**What this pattern guarantees:**
- The fallback only fires when state is `optimistic` (i.e., WS result received but chain not yet confirmed)
- `getContractEvents` uses ABI-typed args for `duelId`, avoiding manual `decodeEventLog`
- The same event-extraction handler (`extractAndVerifyDuelLog`) is reused between `onLogs` and the polling fallback to ensure parity
- After 10 polling attempts at 4s intervals, the polling stops (no timeout state — the `TIMEOUT` state is delegated)

---

## 5. Block Confirmation Counter (verified → finalized)

`finalized` is implemented in the production hook (grv-04). Post-Ronin L2 hardfork (2026-05-12), block times are 100-200ms, so 3-confirmation counters are not user-meaningful. The production hook compares the event's `blockNumber` against the safe head from `getBlock({ blockTag: 'safe' })` (2s `refetchInterval`) and transitions to `finalized` once that number passes.

**What this pattern guarantees:**
- The safe head comes from `getBlock({ blockTag: 'safe' })` — viem's `getBlockNumber` does NOT take a `blockTag` in its parameters type (2.57.16: only `cacheTime`), so a `blockTag` there is a silent no-op that keeps reading `latest`; `getBlock` is the call that actually reads the safe head
- Transition from `verified` to `finalized` occurs only when `state.blockNumber > 0n` and `state.blockNumber <= safeBlock` (the > 0n guard rejects a stale/zero event block number; a failed safe-head fetch exits earlier via the `!safeBlock` check)
- **No drift:** the call site passes `blockTag: 'safe'` (`useDuelResultVerification.ts:168-176`), so rule `game-result-verification/safe-blocktag` is satisfied there — fix the call site, never this rule, only if that changes.

See `on-chain-event-listener` skill for the full L2 finality model.

---

## 6. Tab-Close Recovery (sessionStorage)

The hook persists state to `sessionStorage` when a non-pending state is reached, and rehydrates on mount by re-querying the chain. A 60-second TTL protects against stale data.

**What this pattern guarantees:**
- Only non-`pending` states are persisted (avoids persisting indefinite waiting)
- On rehydrate, the stored `duelId` is used to fire a fresh `getContractEvents` query
- Stale entries (>60s) are cleaned up before processing
- The sessionStorage entry is removed on `verified`, `mismatch`, or `finalized`