# Feature: Pong advisories hardening (post-#1374)

## Context
PR #1374 was squash-merged at a STALE tip (5d29b5d5) on 2026-10-03T22:44Z,
missing 5 commits (R4 incident fixes + review fixes). Restored via PR #1376
(rebased 58b370a1..bd9f1a56 onto main). This feature applies the 8 open
advisories on top of the restored branch.

## Tasks
1. [x] R3-subthreshold-divergence-no-closure (WARNING) — intent re-assertion:
   snapshot handler re-dispatches lastTargetY when the last unacked buffer
   entry is older than PADDLE_INPUT_REASSERT_MS=250; integration server model
   acks realistically; IT-R.5 (lossy) + IT-R.3/4 adaptation.
2. [x] R3-history-404-silent — structured single-line degradation logs
   (unconfigured base + 404), TDD via console spy.
3. [x] R3-keyboard-throttle-first-dispatch — REJECTED as defect with
   evidence: target-Y semantics make dropped inputs self-healing; separate
   pointer/keyboard throttles are intentional (trailing-coalesce vs rAF
   check). Documented at the keyboard block instead.
4. [x] RESOLUTION_TEXT dead export — deleted (zero consumers repo-wide).
5. [x] PongGameMock type parity — addresses as `0x${string}` mirroring
   PongGameProps.
6. [x] PongResultBadge widening — documented as intentional (display-only).
7. [x] drawFrame mock `any` — real PongState/CanvasTokens types.
8. [x] Worker IT.4/LP.3 drift duplication — IT.4 removed (pure loop property
   owned by LP.3), pointer comment left behind.

## Evidence / commits
- `dce86446` — intent re-assertion (task 1) + history degradation logs
  (task 2; history files landed here via prestaging from a hook-blocked
  attempt — message covers task 1 only, this note is the record)
- (next commit) tasks 3-8

## Gates
- (recorded below)
