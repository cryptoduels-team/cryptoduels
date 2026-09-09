---
# Verified: 2026-09-01 — viem 2.56.1 latest stable (project pin ^2.55.19; 2.56.x safe — breaking changes scoped to viem/tempo only), wagmi ^2 (project; latest v3 3.7.7), @sky-mavis/tanto-widget ^0.0.5 (GitHub latest 0.0.6 since 2026-02-06 — no newer release). Ronin L2 hardfork completed 2026-05-12 (block 55,577,490). Skynet RPC SUNSET → use Alchemy/Chainstack/dRPC.
name: game-result-verification
description: On-chain game result verification in React for CryptoDuels — watching DuelResolved events (Wagmi v2 + viem, v3 migration covered), cross-validating WS notifications against chain, deterministic seed interpretation per game type (CoinFlip/Dice/HigherLower), verification state machine (pending → optimistic → verified → finalized → mismatch), useDuelResultVerification hook, polling fallback, race condition handling, and security model for fund-related result display.
trigger: "cuando implementes verificación de resultado on-chain, watch de evento DuelResolved, o mostres resultados de duelos en el frontend"
scope: web3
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
  - "testing WS security"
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

## Wagmi v3 Migration (v2 → v3.7.7)

Wagmi v3 was released 2025-11-19 with major breaking changes ([wagmi@3.0.0 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.0.0)). The `useWatchContractEvent` hook used by `useDuelResultVerification` continues to work, but the surrounding ecosystem changed:

| v2 (old) | v3 (current) | Impact on this skill |
|----------|-------------|---------------------|
| `getAccount()` | `getConnection()` | Renamed. Import from `@wagmi/core` |
| `switchAccount()` | `switchConnection()` | Renamed. Import from `@wagmi/core` |
| `watchAccount()` | `watchConnection()` | Renamed. Import from `@wagmi/core` |
| `switchAccountMutationOptions` | `switchConnectionMutationOptions` | Renamed. Import from `@wagmi/core/query` |
| Connector deps embedded in wagmi | Connector deps = **optional peer deps** ([#4857](https://github.com/wevm/wagmi/pull/4857)) | Must install the connector's own dependency explicitly (e.g. `metaMask` → `@metamask/sdk`, `coinbaseWallet` → `@coinbase/wallet-sdk`, `walletConnect` → `@walletconnect/ethereum-provider`). Source: [wagmi@3.0.0 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.0.0) |
| `useWatchContractEvent(...)` | Same API | Imported from `wagmi` — **no rename** ([wagmi v3 docs](https://wagmi.sh/react/api/useWatchContractEvent)) |

**Breaking change in wagmi 3.7.4:** `Hooks.zone.useDepositStatus` has been removed entirely ([wagmi 3.7.4 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.4)). Migrate to `useWaitForTempoBlock` if cross-chain deposit status monitoring was used. This does NOT affect `useDuelResultVerification` directly, but review any cross-chain deposit flow code.

**wagmi 3.7.7 (2026-08-27):** patch-only release — dependency bumps to `@wagmi/core@3.6.5` and `@wagmi/connectors@8.2.0`, no new breaking changes since the last verify ([wagmi 3.7.7 release](https://github.com/wevm/wagmi/releases/tag/wagmi%403.7.7)).

**Relevant viem 2.55.x changes for OP Stack (Ronin):**

- **Nonce expiring fix** (viem 2.55.13): `eth_getTransactionByBlockNumberAndIndex` no longer consumes nonces when the chain pre-selects an expiring nonce ([#4967](https://github.com/wevm/viem/pull/4967)). Relevant if polling fallback uses sequential nonce-based RPC calls — prevents silent nonce drift during VRF wait.
- **`withRetry` hanging fix** (viem 2.55.11): Fixed hanging when retry callback throws an error ([#4949](https://github.com/wevm/viem/pull/4949)). Relevant for polling fallback reliability — `useWatchContractEvent` retry logic now fails fast instead of hanging indefinitely.
- **`waitForTransactionReceipt` fix for reverted txs** (viem 2.55.9+): Fixed stuck `pending` status for reverted transactions — now resolves with correct status ([#5190](https://github.com/wevm/viem/pull/5190)). Relevant for polling fallback when verifying `DuelResolved` via `getTransactionReceipt` before event arrival.
- **OP Stack receipts** (viem 2.55.0): `blockReceipts` response now includes `depositNonce` + `depositReceiptVersion` on OP Stack chains like Ronin ([#4817](https://github.com/wevm/viem/pull/4817)). When reading transaction receipts for `DuelResolved` verification, the receipt object shape changed.
- **EIP-1898 blockHash params** (viem 2.55.1): `verifySiweMessage` now handles `blockHash`-based historical verification with `requireCanonical` flag ([#4823](https://github.com/wevm/viem/pull/4823)). Relevant if SIWE verification intersects result workflows.
- **`portalAddresses` removed** (viem 2.55.8): Removed `portalAddresses` from `viem/tempo` — replaced by Zone E metadata ([viem 2.55.8 release](https://github.com/wevm/viem/releases/tag/viem%402.55.8)). If any code references `portalAddresses`, migrate to the new Zone E metadata API.
- **OP Stack gas estimation — Isthmus upgrade** (viem 2.55.17): `getOperatorFee` del Gas Price Oracle mejora precisión de gas estimation en OP Stack chains — `maxPriorityFeePerGas` floor de 20 gwei en Ronin L2 se gestiona mejor ([#4290](https://github.com/wevm/viem/pull/4290)). Relevant para polling fallback que usa `simulateContract` para pre-calcular gas de transacciones on-chain.
- **`simulateCalls` asset discovery fix** (viem 2.55.13): `simulateCalls` ahora maneja reverting assets correctamente — no crash cuando un call revert dentro de un bundle ([#4997](https://github.com/wevm/viem/pull/4997)). Muy bajo impacto para CryptoDuels (no usa simulateCalls), pero documentado para futuras mejoras de gas estimation.
- **EIP-4361 SIWE strict RFC 3339** (viem 2.55.16): viem ahora valida timestamps SIWE en formato RFC 3339 estricto ([#4990](https://github.com/wevm/viem/pull/4990)). Bajo impacto — verificacion de resultados no usa SIWE directamente, pero relevante si SIWE verification se intersecta con flujos de resultado.
- **`validateTypedData` safety** (viem 2.55.11): `validateTypedData` ahora rechaza non-standard `uint`/`int` aliases sin `[]`/`[]` ([#4961](https://github.com/wevm/viem/pull/4961)). Seguridad EIP-712 — protege contra ABI ambiguity en sign messages que puedan intersectar flujos duel result.
- **Batched multicall** (viem 2.55.5): Added batched concurrent `multicall` actions within a single aggregate call for improved performance on multi-balance queries ([#4865](https://github.com/wevm/viem/pull/4865)). Useful for batch-fetching player balances in the `/verify` page or duel history screens.

Minimum TypeScript bumped to 5.9.3.

### viem 2.56.x (2026-08-26 → 2.56.1 on 2026-08-31)

- **All breaking changes in 2.56.0 are scoped to `viem/tempo`** ([#5040](https://github.com/wevm/viem/pull/5040)): `Abis.abis` renamed to `Abis.all`, `viem/tempo/zones` exports moved into `viem/tempo`, curried Zone network factories replaced by built-in `Zone` definitions + `Zone.from`, and chain-specific portal registries replaced by `Addresses.zonePortal(id)` ([viem@2.56.0 release](https://github.com/wevm/viem/releases/tag/viem%402.56.0)). CryptoDuels does not import `viem/tempo` — the deposit-approval and result-verification paths (`getContractEvents`, `watchContractEvent`, `verifySiweMessage`) are unaffected, so the upgrade is safe under the project's `^2.55.19` range.
- **viem 2.56.1** (2026-08-31): single `viem/tempo` patch — fixed declaration emit for inferred Tempo chains ([#5052](https://github.com/wevm/viem/pull/5052), [viem@2.56.1 release](https://github.com/wevm/viem/releases/tag/viem%402.56.1)). No impact on this skill.
- **viem v3 is on the horizon:** the npm `next` dist-tag is `3.0.0-next.10` ([viem dist-tags](https://registry.npmjs.org/-/package/viem/dist-tags)). Do not adopt a v3 major until stable; expect the verification path (`getContractEvents`/watch internals) to be re-verified at that point.

**Project pin:** `viem: ^2.55.19`, `wagmi: ^2` (apps/web/package.json). Latest stable viem: **2.56.1** — reachable without a manifest change under `^2.55.19`; 2.55.19 also remains fine because every 2.56.0 breaking change touches `viem/tempo` only. Wagmi v3 latest is 3.7.7; the project deliberately stays on v2 — `useWatchContractEvent` behavior for this hook is unchanged either way.

---

## 1. Trust Model

```
WS notification  →  optimistic  (fast, ~0ms, backend-provided)
Pending tx       →  likely      (tx in mempool, ~1s pre-L2 / ~200ms post-L2)
DuelResolved log →  verified    (on-chain, ~6s pre-L2 / ~400ms post-L2)
'safe' blockTag  →  finalized   (~12s post-L2 hardfork — preferred over raw block counts)
```

> **Post-L2 (2026-05-12)**: block times drop to 100-200ms. Counting raw block confirmations
> (e.g. "3 blocks") produces sub-second windows that are not user-meaningful AND offer no
> security guarantee. Use viem `blockTag: 'safe' | 'finalized'` for the FINALIZED transition
> instead. See `on-chain-event-listener` skill for the full L2 finality model.

**Rules:**
- Show game animation on WS result (good UX)
- Show "You won X USDC" **only after** `DuelResolved` event confirmed
- Seed ALWAYS from on-chain event — NEVER from WS payload
- Backend is a "trusted facilitator" — if it lies, chain catches it
- Post-L2: gate fund-sensitive UI (withdraw enable, balance update) on `'safe'` blockTag, not raw block count

---

## 2. Verification State Machine

The production hook now implements `FINALIZED` (grv-04); only `TIMEOUT` remains delegated. The design:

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
// Illustrative per-game math — production dispatches via apps/web/src/games/interpret-seed.ts (see note below)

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

**Production wiring:** the shipped dispatcher is `apps/web/src/games/interpret-seed.ts` — `interpretSeed(seed, gameType, players, choices?)` delegates to each game plugin's `interpretResult` (`coin-flip/`, `dice/`, `higher-lower/`; plugin structure owned by `add-game` skill). `players: [address, address]` lets resolvers return the real winner address instead of a `1 | 2` index, and `choices` supports commit-reveal games (see `commit-reveal-games`). The per-game math above must stay in parity with `GameResolver.sol` (`@security PARITY` comment in the dispatcher); the dispatcher throws on unknown `gameType`.

---

## 4. useDuelResultVerification Hook

The actual implementation lives at `apps/web/src/duels/hooks/useDuelResultVerification.ts`. Full reference pattern: [references/hook-implementation.md](references/hook-implementation.md).

### Current Implementation Summary

```typescript
// apps/web/src/duels/hooks/useDuelResultVerification.ts
export type VerificationState =
  | { kind: 'pending' }
  | { kind: 'optimistic' }
  | { kind: 'verified'; verifiedResult: VerifiedResult; blockNumber: bigint }
  | { kind: 'finalized'; verifiedResult: VerifiedResult }
  | { kind: 'mismatch'; verifiedResult: VerifiedResult };

export function useDuelResultVerification(
  duelId: bigint | undefined,
  wsWinner: `0x${string}` | undefined,
) {
  // Returns { state, markOptimistic } — verifiedResult travels INSIDE the
  // discriminated union, so 'verified'/'finalized'/'mismatch' always carry it
  // and 'pending'/'optimistic' never do (impossible states unrepresentable).
}
```

### Key implementation details:
- `useWatchContractEvent` with `enabled: !!VAULT_ADDRESS && !!duelId` — disabled when no active duel
- Log scanning and WS-vs-chain cross-validation are extracted into the pure function `extractAndVerifyDuelLog` (`apps/web/src/duels/lib/duel-log-verifier.ts`): exact `duelId` bigint match, `.toLowerCase()` winner comparison, skip-not-throw with structured `onSkip` reasons (`missing-args`, `partial-decode`, `unrelated-duel`) surfaced as JSON `console.error` (`action: 'duel_result_skip'`, GGA security-logging rule)
- **Absorbing terminal states:** a `useRef` guard makes `verified`/`finalized`/`mismatch` monotonic — late `onLogs` replays (StrictMode double-invoke, WS reconnect, reorg) cannot silently downgrade a `mismatch` back to `verified`. State machine resets only on `duelId` change
- Sentry fatal on mismatch is a **required pattern not yet wired** — the hook only sets the `mismatch` state; see §8 and rule `game-result-verification/sentry-mismatch`
- `markOptimistic()` is monotonic: effective only from `pending`
- `FINALIZED` is implemented (grv-04): the event's `blockNumber` is compared against `useBlockNumber({ watch: true, chainId })`; pass `blockTag: 'safe'` explicitly for the post-L2 ~12s guarantee (rule `game-result-verification/safe-blocktag`)
- sessionStorage persistence + restore with 60s TTL (grv-03), cleaned up on `verified`/`mismatch`/`finalized`
- `chainId` passed to `useWatchContractEvent` for correct chain targeting

### useWatchContractEvent Options (Wagmi v3 — same API as v2)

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
| `pollingInterval` | `number` | config default | Pre-L2: `4_000` (4s). Post-L2 (2026-05-12): omit and inherit client default — Ronin block ~150ms makes 4s polling miss windows. If overriding, use `500-1000` |
| `strict` | `boolean` | `false` | `true` — reject logs that don't match ABI |
| `syncConnectedChain` | `boolean` | config default | `false` — we pin `chainId` explicitly |
| `batch` | `boolean` | `true` | Keep `true` — onLogs receives an array; iterate to find matching `duelId` |

**IMPORTANT:** Do NOT wrap `onLogs` in `useCallback` — React Compiler handles memoization. Manual `useCallback`/`useMemo` is banned in this project.

> **React 19.2+**: `useEffectEvent` is available for stable event handlers. Use it when `onLogs` captures outer state that the compiler cannot track — it replaces the `useCallback + useEffect` pattern for event listeners. Example: `const onLogsRef = useEffectEvent((logs) => { ... })` passed directly to `useWatchContractEvent`.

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
- Show prize amount ONLY from the chain `verifiedResult` (`state.kind` is `verified`, `finalized`, or `mismatch` — on mismatch the on-chain amount prevails) — never from WS alone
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
([wagmi#3883](https://github.com/wevm/wagmi/issues/3883)). Add a 10s safety net using
`getContractEvents` (ABI-typed wrapper around `eth_getLogs`) — code in
[references/hook-implementation.md §4](references/hook-implementation.md).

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
verification path. For replay UI (player addresses), pair with `DuelCreated(duelId, player1,
player2, gameType, tier, amount)`. Source of truth: `apps/web/src/contracts/vault-abi.ts`.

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

**Sentry integration (required pattern — not wired in the hook today; grep confirms no `captureMessage`/`result-mismatch` in `apps/web/src` as of 2026-09-01; tracked by rule `game-result-verification/sentry-mismatch`):**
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

Always derive `details` from `interpretSeed(gameType, onChainSeed)` (§3) — never from WS.
Animations trigger only after the seed is available; same seed = identical replay.

| Game | `details` shape | Animation |
|------|-----------------|-----------|
| CoinFlip | `{ result: "HEADS" \| "TAILS" }` | Coin spins, lands on result |
| Dice | `{ p1Roll: 1-6, p2Roll: 1-6 }` | Both dice roll, stop at seed values |
| HigherLower | `{ p1Value: 1-100, p2Value: 1-100 }` | Numbers count up, highlight higher |

**Replay guarantee**: any user can recompute the outcome from `seed` in `DuelResolved` —
no backend trust required. Animation patterns: see `framer-motion-game-animations` skill.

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

**Post-L2 hardfork (2026-05-12)**: do NOT count raw blocks. Block times of ~150ms make
3-block windows (≈450ms) meaningless to users AND to security (no real reorg protection).

Use viem `blockTag` instead of arithmetic on block numbers:

```tsx
import { useBlockNumber } from 'wagmi';

// 'safe' = ~12s post-L2 (one fast-finality epoch), suitable for fund-sensitive UI
const { data: safeBlock } = useBlockNumber({
  watch: true,
  chainId: CHAIN_ID,
  blockTag: 'safe',
});

// Capture log.blockNumber when DuelResolved arrives, then transition once safeBlock catches up
useEffect(() => {
  if (state !== 'verified' || !verifiedResult || !safeBlock) return;
  if (verifiedResult.blockNumber <= safeBlock) {
    setState('finalized');
    sessionStorage.removeItem(`duel:${duelId}`);
  }
}, [safeBlock, state, verifiedResult]);
```

**Display:** During VERIFIED, show "Confirmando finalidad..." (no counter). On FINALIZED,
show a checkmark + "Finalizado". This communicates security guarantee, not arbitrary block math.

For backend-side finality semantics, see `on-chain-event-listener` §Finalidad.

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

## 12. VRF Coordinator Event & RPC Infrastructure

**`RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed)`** — emitted by the VRF coordinator BEFORE `DuelResolved`. Mainnet: `0x16a62a921e7fec5bf867ff5c805b662db757b778`. Saigon: `0xa60c1e07fa030e4b49eb54950adb298ab94dd312`. Source: `contracts/contracts/test/TestnetVRFCoordinator.sol:57`.

- Watch this event during the PENDING window to show "VRF en proceso..." progress UI.
- Do NOT use its `randomSeed` to compute the winner — use `seed` from `DuelResolved` (vault applies it via GameResolver).
- Sibling skill `e2e-testing-patterns/references/duel-lifecycle-e2e.md` aligned with this name during the Q2 2026 refresh.

**Skynet RPC sunset (2026):** For verification reads (`getContractEvents`, `readContract`), use Alchemy (300M CU free), Chainstack (3M req/month free, WS+archive), or dRPC (decentralized, generous free tier). All support chain ID `2020` (mainnet) / `202601` (Saigon L2). If primary RPC fails, retry on secondary before showing "verificación pendiente".

---

## 13. Reference Map

| Reference | When to read |
|-----------|-------------|
| `docs/GAMES.md` | Exact seed formulas per game type |
| `docs/SECURITY.md` §Trust Model | Backend trust boundaries |
| `apps/web/src/duels/hooks/useDuelResultVerification.ts` | Current hook implementation |
| `apps/web/src/duels/lib/duel-log-verifier.ts` | Pure log-verification contract (skip reasons, case-insensitive cross-validation) |
| `apps/web/src/duels/ui/DuelResultVerifier.tsx` | Production verifier UI (renders `finalized`; formats prize via `PrizeDisplay`) |
| `apps/web/src/shared/lib/verification-reducer.ts` | Shared 6-state machine (includes `timeout`) + `isTerminalState` |
| `apps/web/src/games/interpret-seed.ts` | Production seed dispatcher — delegates to per-game `interpretResult` |
| `apps/web/src/contracts/vault-abi.ts` | Deployed DuelResolved ABI (source of truth) |
| `frontend-web3` skill §Wagmi v3 | `useWatchContractEvent` setup (v3 compatible) |
| `add-game` skill | Full game plugin structure |
| `framer-motion-game-animations` skill | Animation components tied to seed |
| `references/hook-implementation.md` | Extended hook pattern: race conditions, polling fallback, finalized state, tab-close recovery |
| `references/replay-fairness.md` | Replay data model details, `/verify` page spec, subgraph schema |
| `on-chain-event-listener` skill §Finalidad | Post-L2 `safe`/`finalized` block tag model |
| `commit-reveal-games` skill | L2 hardfork timeline + post-MVP commit-reveal alternative |
