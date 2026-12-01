---
name: write-adr
description: >-
  Author architecture decision records into docs/adr/ using the repo format
  (declarative H1, Context/Decision/Consequences/Alternatives) and the
  NNNN-slug four-digit numbering convention. Scope: the authoring flow only —
  dependency admission decisions land here as ADRs via evaluate-dependency,
  and existing ADRs are never rewritten, only superseded.
trigger: "cuando escribas o registres un ADR en docs/adr/"
auto_invoke:
  - "write a new ADR"
  - "record an architecture decision"
  - "document a build vs buy tradeoff"
allowed-tools: Read Write Edit Glob Grep
scope: shared
metadata:
  filePattern:
    - "docs/adr/**"
    - "docs/templates/adr.md"
  updated: "2026-08-30"
---

<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->

# Write ADR — Architecture Decision Records

Flow for capturing a decision that is expensive to reverse. Reference format:
`docs/templates/adr.md`, harmonized with the exemplar
`docs/adr/0008-redis-fail-closed.md`.

## When an ADR is warranted

- Choosing between competing technical approaches with lasting cost
  (statefulness model, storage, consensus of truth, money flow).
- Accepting a risk deliberately (fail-closed, pausing a surface).
- Adopting or rejecting a dependency with fund or chain exposure
  (produce it via `evaluate-dependency`).

Refactors, bug fixes, and obvious choices: no ADR — the commit message is enough.

## Procedure

1. **Pick the number.** `ls docs/adr/` and take the next four-digit number
   (`0009`, `0010`, ...). Three-digit names are drift — never introduce them.
2. **Name the file** `docs/adr/NNNN-kebab-slug.md`, slug = the decision, not
   the technology hype (`0008-redis-fail-closed`, not `0008-use-redis`).
3. **Copy `docs/templates/adr.md`** and fill every section:
   - H1: declarative title, no "ADR-NNNN:" prefix.
   - One-line summary under the H1 (what was decided, in the affirmative).
   - Context: the tension with facts — files, numbers, incidents referenced by path.
   - Decision: "We will ..." — where it applies and where it does not.
   - Consequences: Positive / Negative / Trade-off, all three present.
   - Alternatives Considered: each with a one-line rejection reason.
   - **PER — Path Erasure Rate**: the four bullets (routes erased, routes
     restricted, residual monitored, invariants intact) — no bullet left empty.
     The gate `scripts/check-adr-per.mjs` verifies this section for every ADR
     new or modified in the branch range (existing ADRs are grandfathered); it
     runs in the pre-commit hook and in `pnpm ci:local` (stage `adr-per`).
4. **Language:** the document is technical artifact — English.
5. **Link, don't copy.** Reference other ADRs as `ADR-NNNN`; reference code by
   repo-relative path.
6. **Commit** as its own `docs(adr): ...` change or with the implementing
   change it authorizes.

## Superseding

Never edit an accepted ADR's decision. Write a new ADR whose Context cites the
old one and whose Decision states the replacement; add one line to the old
file: `> Superseded by ADR-NNNN.` That is the only permitted edit.

## Boundaries

- This skill writes ADRs; it does not review code (`enterprise-review`) and
  does not perform security audits (`self-security-audit`) — those may
  *recommend* an ADR.
- If a decision changes WS protocol, contracts, or fund flows, the ADR must
  name which `docs/product/PRE-MAINNET-CHECKLIST.md` items it affects.

## Quality gate (self-check before commit)

- [ ] Filename matches `NNNN-slug.md` and the number is next in sequence.
- [ ] All six template sections present and filled (no `<placeholders>` left).
- [ ] The PER section survives `node scripts/check-adr-per.mjs` on this branch.
- [ ] Consequences include a negative — a decision with no cost isn't one.
- [ ] Alternatives section rejects at least two options with reasons.
