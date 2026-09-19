# Docs reorganization + Spanish language policy

## Context

PR #1239 audited `docs/` content and freshness (index, flow diagrams, purge) but did
not reorganize the tree: 31 `.md` files still sit flat in `docs/` root. The director
also ruled that **docs must be in Spanish**, overriding the English-artifact convention
that PR #1239 applied to part of the corpus (17 files remain in English).

## Scope

1. Physical reorganization: 11 product docs -> `docs/product/`, 17 constitutions ->
   `docs/constitutions/`.
2. Update every reference (69 files: skills, app/contract comments, root README).
3. Regenerate `docs/README.md` index with the new paths and the Spanish policy.
4. Delete untracked generated artifacts `contracts/mutation-report-*.md`.
5. Translate the 17 English docs to Spanish, EXCEPT the 4 historical ADRs
   (repo convention: ADRs are never rewritten, only superseded).
6. Language policy going forward: new docs in Spanish (director decision).

## Tasks

- [x] T1 reference map (git grep) — done: 88 files updated
- [x] T2 git mv product/ + constitutions/ (commit bcb2ca03)
- [x] T3 bulk path update + index rewrite
- [x] T4 verify: 0 old paths, 0 broken relative links
- [x] T5 PR #1243 opened (branch docs/docs-reorganization)
- [x] T6 translation of English docs to Spanish (17 files via 4 writer batches, commit 88694ffd)

## Review disposition

Native review lineage `review-da29ad807840cf6c` (high tier, 162 paths, 4 lenses) escalated to
a terminal stop: reason `native_stop_required`, cause `unknown_causality`, finding
`R4-HistoryFragmentation`. Three of four reviewer runs captured results before the stop.
Per the stop table this is maintainer-inspect territory or a clone-scoped disable decision.
Delivery (merge of PR #1243) remains the director's call under ordinary policy.

## Native inspection outcome (2026-09-19, director-ordered)

Read the native record at `.git/gentle-ai/review-transactions/v2/review-da29ad807840cf6c`:

- All four lens results WERE captured by the native CLI (the group tool's fourth-slot
  failure did not lose the reliability artifact).
- R2-01-broken-link (readability, CRITICAL, deterministic): **REAL** — `product/SPEC.md`
  linked `diagrams/README.html` relatively. Fixed in commit `04c53e67`; full-tree link
  check (md+html) now reports zero broken links. Root cause of the miss: the earlier
  checkers only validated `.md` targets, not `.html`.
- R3-001, R3-002, R3-003 (reliability, CRITICAL, deterministic): **false positives** —
  the quoted contents do not exist in the candidate tree; the actual lines use
  `../constitutions/...` and `../../CONTEXT.md` / `../../GGA-rules.md`, all of which
  resolve (targets verified to exist).
- R4-HistoryFragmentation: natively downgraded (`unverified_location`); inherent to a
  rename-heavy reorganization, history remains followable with `git log --follow`.
- Three unrelated lineages sit `active/reviewing` in the inventory (writer-session
  leftovers, 0-1 lens each, no findings). Abandoning them needs an explicit director
  decision with native inputs; left untouched.

## Evidence

- Language scan 2026-09-19: 33/50 docs ES; EN: SPEC, compliance, dependencies,
  DUEL-GAMES-CONSTITUTION, HOOKS-INVENTORY, NOTICE-alfred-dev, 4 ADRs, threat-model,
  5 runbooks, 5 templates.
- `contracts/mutation-report-*.md` are untracked (never committed) -> plain delete.
