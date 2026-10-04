# Feature: Capture strictness + typed errors (review follow-ups round 2)

Status: in-progress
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

- [ ] 1. Capturer: `--fail-on-gap` + `--rpc-url`, shared `capturedAt`, chunkBounds helper.
- [ ] 2. Shared: typed UnregisteredGameTypeError + tests.
- [ ] 3. Golden test: document structural-check anchor explicitly.
- [ ] 4. End-to-end verification: real RPC run (clean exit) + forced-gap run
      via bogus --rpc-url (non-zero exit, manifest with gaps).
- [ ] 5. Full gates + push.

## Evidence

(commits recorded here)
