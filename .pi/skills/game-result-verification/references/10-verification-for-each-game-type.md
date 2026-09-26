# game-result-verification — reference material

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
1. `errorReport.captureMessage('Duel result mismatch: WS vs on-chain winner', { level: 'fatal', tags: { security: 'result-mismatch' }, extra: { wsWinner, chainWinner, duelId } })`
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
| `docs/product/GAMES.md` | Exact seed formulas per game type |
| `docs/product/SECURITY.md` §Trust Model | Backend trust boundaries |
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
| `commit-reveal-games` skill | RETIRED — directory deleted. No player-choice games exist; the seed assigns both values. |
