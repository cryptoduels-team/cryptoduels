# Feature: Golden capture hardening (review follow-ups)

Status: complete
Branch: feat/golden-event-regression-tests (PR #1380)
Created: 2026-10-05
Source: informational findings from native review lineages
review-a904c41529bc8fd2 and review-975c988b23f1f98a.

## Goal

Resolve the 14 non-blocking review findings, grouped:

1. Capture resilience: explicit gap logging with block ranges, unknown-topic
   accounting, accurate scan counter with throttled progress.
2. Readability: stale output-path header comment; duplicated lower-bound logic.
3. Test design: golden test reimplements per-game-type win rules — extract the
   win rule into the shared game plugins as the single source, so resolve()
   and getAssignment() are structurally consistent and the golden test
   cross-checks through the plugin's own rule, not a copy.

## Tasks

- [x] 1. Shared: `winnerFromAssignment` on GamePlugin; `resolve()` derives via
      `resolveViaPlugin`; registry `get()`; golden test consumes the plugin rule.
- [x] 2. Capturer: gap manifest (`capture-manifest.<chain>.json` with exact ranges),
      unknown-topic0 counter, exact scanned-blocks counter, progress every 25 waves.
- [x] 3. Readability: header output path fixed; single lower-bound computation.
- [x] 4. Verification: type-check 5/5, biome clean, worker 2517 ✓, shared 473 ✓,
      jscpd diff 0, end-to-end real-RPC run of the capturer (manifest + counters
      observed), fixtures restored after the probe.

## Evidence

- refactor(shared): single-source duel win rules in game plugins
- feat(worker): capture manifest, gap accounting, scan counters
- Pushed to PR #1380 (stacked on feat/jscpd-54-dead-code-semantic).

## Deferred findings (documented, accepted)

- Synthetic provenance findings (R2/R3/R4-synthetic-*): already resolved in HEAD —
  real data replaced interim fixtures.
- make-synthetic-fixtures destructive wipe: intentional dev-only tool, documented
  in tests/golden/README.md.
