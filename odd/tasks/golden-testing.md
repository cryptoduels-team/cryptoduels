# Feature: Golden Event Regression Tests (Real On-Chain Data Replay)

Status: in-progress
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
- [ ] 4. Capture real Saigon events (background backward scan running; quotas: DuelCreated✓ DuelResolved✓ SkillDuelResolved✓ Deposited 1/5, DuelCancelled/Withdrawn pending).
- [x] 5. Worker golden tests: decode seam (`vault-duel-event-decode.golden.test.ts`).
- [x] 6. Worker golden tests: pipeline seam + idempotency replay (`vault-duel-pipeline-replay.golden.test.ts`).
- [x] 7. Shared golden tests: real seeds → game-plugin resolution (`duel-seed-interpretation.golden.test.ts`).
- [x] 8. Wire package.json scripts (`capture:golden`, `test:golden`) + `tests/golden/README.md`.
- [ ] 9. Full verification (tests, biome) + work-unit commits; replace synthetic interim fixtures with real capture before merge.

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
