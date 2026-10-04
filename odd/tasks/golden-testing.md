# Feature: Golden Event Regression Tests (Real On-Chain Data Replay)

Status: complete (pending user delivery decision)
Branch: feat/golden-event-regression-tests
Created: 2026-10-05

## Goal

Close the golden-testing gap identified in the testing-strategy review: replay
real, captured on-chain event logs (viem `Log` shape) through the worker event
pipeline and shared game-interpretation logic, asserting outputs against
committed golden files (readable, reviewable JSON).

## Standards applied (2026)

- Vitest `toMatchFileSnapshot` with `.golden.json` (official Vitest snapshot guide).
- CI safety: snapshots are never written in CI; mismatches and obsolete snapshots fail.
- Deterministic normalization: volatile fields (timestamps, capture metadata) are
  normalized before comparison; custom serializer/normalizer approach.
- Real data, not synthetic: fixtures captured from Ronin Saigon testnet via viem
  `getContractEvents`, with full capture provenance (chainId, address, block range,
  txHash, logIndex) committed alongside.
- Mutation-resistance mindset: golden outputs assert full effect sets (state ops,
  bus events, WS notifications), not just happy-path returns.

## Golden seams (from exploration report)

1. `decodeEventLog` (worker, `apps/worker/src/events/processor.ts:156-165`) — raw Log → {eventName, args}.
2. `EventProcessor.processLogs` (worker, `processor.ts:100`) — Log batch → full effect fan-out.
3. Shared game plugins (`packages/shared/src/types/game-plugin.ts`) — real VRF seeds → assignments/winners.

## Tasks

- [x] 1. Research 2026 golden/snapshot standards (Vitest official docs, CI behavior, file snapshots).
- [x] 2. Explore pipeline + fixture infra (scout report in session memory).
- [x] 3. Design fixture schema + capture script (`apps/worker/scripts/capture-golden-events.ts`).
- [x] 4. Capture real Saigon events — 989 logs across full vault history: 197 DuelCreated, 138 DuelResolved (real VRF seeds), 5 DuelCancelled, 545 Deposited, 76 Withdrawn, 28 SkillDuelResolved; draw/seed-request events unused on Saigon (0). chainId 202601 (Saigon post-L2).
- [x] 5. Worker golden tests: decode seam (`vault-duel-event-decode.golden.test.ts`).
- [x] 6. Worker golden tests: pipeline seam + idempotency replay (`vault-duel-pipeline-replay.golden.test.ts`).
- [x] 7. Shared golden tests: real seeds → game-plugin resolution (`duel-seed-interpretation.golden.test.ts`).
- [x] 8. Wire package.json scripts (`capture:golden`, `test:golden`) + `tests/golden/README.md`.
- [x] 9. Full verification (worker 2517✓, shared 471✓, biome clean) + work-unit commits.

## Evidence (work-unit commits)

- 291d715c feat(worker): add golden duel event capture script
- 8afead65 test(worker): pin duel event decode + pipeline effects to golden files
- 3d9ec814 test(shared): pin duel seed interpretation against real VRF seeds
- 8d61a25f chore(worker): track golden duel event feature in ODD task doc
- e9e2a43d test(worker): pin real Saigon duel event capture and goldens
- b98e0ea6 test(shared): interpret 138 real VRF duel seeds with corrected win rules

## Findings from real data

- CoinFlip winner is the HOLDER (`seed >> 8 % 2`), not the greater face value; RPS is
  a cyclic mod-3 relation — per-game-type win rules now pinned in shared goldens.
- DuelCancelled exists (5 events) near deployment; emergencyCancel was used.
- Saigon chain id per viem post-L2: 202601.
- Background long scans die silently in this environment — poll and keep foreground.

## Design decisions

- Screaming architecture naming: `captured-duel-events/`, `pinned-decoder-output/`,
  `pinned-pipeline-effects/`, `duel-seeds.golden.json`, `vault-duel-event-decode`,
  `vault-duel-pipeline-replay`, `duel-seed-interpretation` — names state the domain,
  not the technique.
- Fixture location: `apps/worker/tests/golden/captured-duel-events/<chain>/*.json` (worker vitest
  config already includes `tests/**/*.test.ts`).
- Shared seeds fixture: `packages/shared/src/types/__golden__/duel-seeds.golden.json`.
- Pinned outputs written via `toMatchFileSnapshot` so PR diffs are readable JSON.
- Volatile fields masked (`golden-json.ts`): timestamps, per-run correlation ULIDs.
- Capture ABI discovered gap: real vault ABI includes `replayHash` in skill events and
  separate `DuelSeedStored` / `DuelSeedRequested` events — capture covers all 9 duel events.
- Synthetic interim fixtures (`make-synthetic-fixtures.ts`) validate the machinery and keep
  CI green; labeled `synthetic interim` in meta and replaced by real capture before merge.

## Evidence

(commits recorded here per task)
