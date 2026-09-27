# Game Result Verification — Hook Implementation

Extended implementation patterns for `useDuelResultVerification` and `DuelResultVerifier`.
The current production hook lives at `apps/web/src/duels/hooks/useDuelResultVerification.ts`.
Load this file only when extending the hook (race conditions, polling fallback, finalized state).

> **State machine**: production is now a discriminated union — `pending | optimistic | verified | finalized | mismatch`
> with absorbing terminal states. `timeout` lives in `apps/web/src/shared/lib/verification-reducer.ts`.
> See SKILL.md §2 for the full diagram.

---

## 1. Baseline Hook Pattern

The production file at `apps/web/src/duels/hooks/useDuelResultVerification.ts` wires `extractAndVerifyDuelLog` (from `apps/web/src/duels/lib/duel-log-verifier.ts`), a `terminalRef` absorbing guard, the `useBlockNumber` finality transition, and sessionStorage persistence/restore. Treat the repo file as source of truth. Do NOT add `useCallback`/`useMemo` (React Compiler is active and bans manual memoization).

**What the hook guarantees:**
- `useWatchContractEvent` listens for `DuelResolved` events at `VAULT_ADDRESS` with `chainId` pinning and a per-duel `enabled` guard
- Log scanning cross-validates winner via `.toLowerCase()` case-insensitive comparison against the WS winner
- A pure verifier function (`extractAndVerifyDuelLog`) handles skip-not-throw with structured reasons (`missing-args`, `partial-decode`, `unrelated-duel`)
- A `useRef` absorbing guard makes `verified`/`finalized`/`mismatch` monotonic — replays cannot downgrade a `mismatch` back to `verified`
- `markOptimistic()` is effective only from `pending`

---

## 2. DuelResultVerifier UI Component

Production lives at `apps/web/src/duels/ui/DuelResultVerifier.tsx`: it renders a `finalized` branch, formats the amount through `PrizeDisplay`, and auto-calls `markOptimistic()` on mount when a `wsWinner` is present while still `pending`.

**What the component guarantees:**
- Prize amount is displayed only when `state.kind` is `verified`, `finalized`, or `mismatch` — never from WS alone
- The wrapper uses `role="status" aria-live="polite"` for screen reader announcements
- Mismatch and timeout states use `role="alert"` for urgent announcement
- A withdraw CTA is gated on the timeout state with an `onCancelDuel` callback

---

## 3. Race Condition: Event Arrives Before WS

The hook handles the inverse ordering (event before WS) via a `pendingChainResultRef` so that cross-validation happens whichever arrives last. When the chain event arrives first, the result is stored in the ref; when WS arrives second, a `useEffect` watching `wsWinner` cross-validates against the pending chain result.

**What this pattern guarantees:**
- `pendingChainResultRef.current` holds the latest chain result before WS confirmation
- `pendingWsWinnerRef.current` holds the latest WS winner before chain confirmation
- The `useEffect([wsWinner])` cross-validates both directions, so neither ordering produces a stale verdict

---

## 4. Manual Polling Fallback (wagmi#3883)

`useWatchContractEvent` can silently miss events when combined with other watched hooks (known issue: wagmi#3883). A 10-second fallback polls `getContractEvents` directly on the `DuelResolved` event, scoped to the current `duelId` and `VAULT_ADDRESS`.

**What this pattern guarantees:**
- The fallback only fires when state is `pending` (i.e., not yet `verified` or `mismatch`)
- `getContractEvents` uses ABI-typed args for `duelId`, avoiding manual `decodeEventLog`
- The same event-extraction handler is reused between `onLogs` and the polling fallback to ensure parity

---

## 5. Block Confirmation Counter (verified → finalized)

`finalized` is implemented in the production hook (grv-04). Post-Ronin L2 hardfork (2026-05-12), block times are 100-200ms, so 3-confirmation counters are not user-meaningful. The production hook uses `useBlockNumber` with `blockTag: 'safe'` to compare against the event's `blockNumber` and transition to `finalized` once the safe block catches up.

**What this pattern guarantees:**
- `useBlockNumber({ watch: true, blockTag: 'safe' })` provides a live safe block number
- Transition from `verified` to `finalized` occurs only when `event.blockNumber <= safeBlock`
- The explicit `blockTag: 'safe'` is required (rule `game-result-verification/safe-blocktag` flags its omission)

See `on-chain-event-listener` skill for the full L2 finality model.

---

## 6. Tab-Close Recovery (sessionStorage)

The hook persists state to `sessionStorage` when a non-pending state is reached, and rehydrates on mount by re-querying the chain. A 60-second TTL protects against stale data.

**What this pattern guarantees:**
- Only non-`pending` states are persisted (avoids persisting indefinite waiting)
- On rehydrate, the stored `duelId` is used to fire a fresh `getContractEvents` query
- Stale entries (>60s) are cleaned up before processing
- The sessionStorage entry is removed on `verified`, `mismatch`, or `finalized`