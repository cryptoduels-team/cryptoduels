# Golden Duel Event Regression Tests

Real on-chain duel events captured from a live Ronin network are replayed
through the production code paths and their outputs are pinned to committed
golden files. Any change in event decoding, duel effect fan-out, or seed
interpretation fails here with a readable JSON diff.

## Directory layout (screaming architecture)

| Path | Holds |
| --- | --- |
| `captured-duel-events/<chain>/*.json` | Raw captured vault duel events (viem `Log` shape + capture provenance) |
| `pinned-decoder-output/<chain>/*.golden.json` | Pinned decoded duel facts per event (decodeEventLog + vaultAbi) |
| `pinned-pipeline-effects/<chain>/*.golden.json` | Pinned full effect fan-out of `EventProcessor.processLogs` + idempotency replay proof |
| `make-synthetic-fixtures.ts` | Dev-only synthetic interim fixtures (NEVER commit its output as captured data). Refuses to run in CI/production, and requires `--i-know-these-are-interim` when the captured-duel-events directory already holds data |
| `golden-json.ts` | Deterministic serialization: bigint→string, sorted keys, masked timestamps/correlation ids |

## Capture workflow

```bash
# Capture real duel events from Saigon (or mainnet when configured)
pnpm capture:golden -- --blocks 9000000 --concurrency 10

# Regenerate pinned goldens after an intentional behavior change
pnpm --filter worker exec vitest run tests/golden -u
pnpm --filter shared exec vitest run src/types/duel-seed-interpretation.golden.test.ts -u
```

The capture script also derives `packages/shared/src/types/__golden__/duel-seeds.golden.json`
(real VRF seeds from `DuelResolved` events) consumed by the shared
`duel-seed-interpretation.golden.test.ts`.

## Rules

1. **Real data only.** Fixtures under `captured-duel-events/` must originate
   from `capture-golden-events.ts`. Synthetic fixtures carry
   `source: "synthetic interim"` metadata and must be replaced before merge.
2. **Review goldens like code.** Pinned outputs are JSON — PR diffs must be
   readable and every hunk explainable.
3. **CI never writes.** Vitest fails on mismatch, missing, and obsolete
   snapshots when `CI` is set; only explicit `-u` regenerates.
4. **Volatile fields are masked**, never pinned: `capturedAt` in meta is
   provenance (not compared), run-time `correlationId`s and `Date.now()`
   state timestamps are masked by `golden-json.ts`.
5. **Idempotency is pinned, not assumed.** The replay golden proves that a
   duplicate delivery of the real batch produces zero new effects.

## Known limitations

- **Seed coverage**: the Saigon capture only observed `DuelResolved` events for
  CoinFlip duels (gameType 0) — real-seed anchoring for Dice, HigherLower and
  RPS relies on property/unit tests until real seeds are captured (e.g. from
  mainnet). Real seeds cannot be fabricated by definition.
- **Zero-log fixtures**: events never emitted on the captured chain produce
  no decode assertions; the corpus test pins `meta.count === logs.length` so
  provenance stays honest.
- **pnpm arg forwarding**: `--` before capture flags is REQUIRED
  (`pnpm capture:golden -- --blocks N`); without it the flags never reach the
  worker script.
- **`--fail-on-gap` enforces full coverage**: the run exits non-zero when
  retry-exhausted gaps exist OR the quota-met early stop left a remainder
  unscanned. Raise `--min` or widen the scan if full coverage is required.

## What each pinned golden protects

| Golden | Protects against |
| --- | --- |
| `*.decoded.golden.json` | Vault ABI drift vs worker `vaultAbi` (renamed/reordered args, dropped events) |
| `duel-pipeline.saigon.golden.json` | Silent changes in duel state transitions, WS notifications, domain events, matchmaking clears |
| `duel-pipeline.saigon.replay.golden.json` | Regression of txHash:logIndex idempotency on real data |
| `duel-seeds.golden.json` + `duel-seed-interpretations.golden.json` | Seed→assignment→winner math drift across worker/web/subgraph |
