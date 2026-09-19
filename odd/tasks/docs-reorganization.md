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

- [ ] T1 reference map (git grep) — done: 69 files
- [ ] T2 git mv product/ + constitutions/
- [ ] T3 bulk path update + index rewrite
- [ ] T4 verify: 0 old paths, relative links resolve
- [ ] T5 commit + PR
- [ ] T6 translation of English docs to Spanish (16 files, excluding ADRs)

## Evidence

- Language scan 2026-09-19: 33/50 docs ES; EN: SPEC, compliance, dependencies,
  DUEL-GAMES-CONSTITUTION, HOOKS-INVENTORY, NOTICE-alfred-dev, 4 ADRs, threat-model,
  5 runbooks, 5 templates.
- `contracts/mutation-report-*.md` are untracked (never committed) -> plain delete.
