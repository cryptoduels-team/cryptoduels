# Feature: Golden capture hardening (review follow-ups)

Status: in-progress
Branch: feat/golden-event-regression-tests (same PR #1380)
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

- [ ] 1. Shared: add `winnerFromAssignment` to GamePlugin; derive resolve() from
      it per plugin; golden test consumes the plugin rule (no reimplementation).
- [ ] 2. Capturer: gap manifest (failed chunk ranges) in log + fixture meta;
      unknown-topic counter; accurate scanned-blocks counter; throttled progress.
- [ ] 3. Capturer readability: fix stale header comment; dedupe lower-bound logic.
- [ ] 4. Verification: type-check, biome, worker + shared suites, jscpd, push.

## Evidence

(commits recorded here)
