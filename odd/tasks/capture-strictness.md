# Feature: Capture strictness + typed errors (review follow-ups round 2)

Status: complete
Branch: feat/golden-event-regression-tests (PR #1380)
Created: 2026-10-05
Source: informational findings from native review lineage review-c69e483a55f6a20a.

## Goal

1. R3-gap-exit: `--fail-on-gap` flag — capture exits non-zero when any block
   range went unscanned after exhausted retries; also `--rpc-url` override for
   deterministic gap-path verification and third-party RPC migration.
2. R3-rule-tautology: document in the golden test that the consistency check is
   structural and the on-chain anchor is the pinned value set.
3. R3-dup-end: extract `chunkBounds` helper — single place computing chunk
   [start, end].
4. R3-get-throw: typed `UnregisteredGameTypeError` in packages/shared.
5. R3-manifest-time: single `capturedAt` per run shared by all fixture files
   and the manifest (consistent provenance).

## Tasks

- [x] 1. Capturer: `--fail-on-gap` (exit 3 via process.exitCode) + `--rpc-url`,
      single `capturedAt` per run, `chunkBounds` helper.
- [x] 2. Shared: typed `UnregisteredGameTypeError` carrying gameType (TDD RED→GREEN).
- [x] 3. Golden test: structural-check anchor documented (pinned values = on-chain anchor).
- [x] 4. End-to-end: clean real-RPC run exit 0; forced-gap run via local mock RPC
      (blockNumber OK, getLogs -32005) → 22 gaps / 4180 blocks in manifest, exit 3.
- [x] 5. Gates: type-check 5/5, biome, worker 2517 ✓, shared 473 ✓, jscpd 0. Pushed.

## Evidence

- feat(worker): strict capture completeness and RPC override
- refactor(shared): typed UnregisteredGameTypeError from plugin registry
- chore(worker): track capture strictness follow-ups in ODD doc
