---
name: evaluate-dependency
description: >-
  Library admission decision framework for CryptoDuels: license, maintenance
  health, bundle/gas size, alternatives, and supply-chain risk, ending in an
  accept/reject verdict recorded as an ADR via write-adr and a row in
  docs/dependencies.md. Scope: the admission decision only — not deep repo
  analysis of our own codebase (analyze-new-repo) and not vulnerability
  scanning of already-admitted deps (vulnerability-scanner).
trigger: "cuando evalúes añadir o rechazar una librería/dependencia nueva"
auto_invoke:
  - "should we add this package"
  - "evaluate a new dependency for admission"
allowed-tools: Read Write Edit Glob Grep Bash
scope: shared
metadata:
  filePattern:
    - "package.json"
    - "docs/dependencies.md"
  updated: "2026-08-30"
---

<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->

# Evaluate Dependency — admission framework

Decide whether a library enters the dependency graph. The output is a
decision, not an analysis essay: accept, reject, or accept-with-constraints,
recorded where future maintainers will find it.

## Boundaries vs sibling skills

| Concern | Owner |
|---|---|
| Understanding *our* unfamiliar repo/module structure | `analyze-new-repo` |
| SCA/vulnerability scanning of existing deps | `vulnerability-scanner`, CI audit |
| Deciding whether a *new* dep should exist at all | this skill |

## Criteria (score each: pass / fail / risk)

1. **License** — must be compatible with the repo's licensing posture
   (MIT/Apache/ISC expected; GPL-family requires human sign-off; fund-adjacent
   code gets no exceptions without an ADR).
2. **Maintenance health** — last release date, open-issue aging, bus factor
   (solo-maintainer = risk), security policy presence, response history to
   reported vulns.
3. **Size and side effects** — bundle size for `apps/web` (Core Web Vitals
   budget — `core-web-vitals` skill), transitive tree depth, install-time
   scripts (postinstall = supply-chain surface), runtime globals/monkey-patching.
4. **Alternatives** — is the capability already covered? Node stdlib, an
   installed dependency, a platform feature (viem, zod, React 19), or ~20
   lines we own? Deletion before addition: a "no" here kills the admission.
5. **Supply-chain risk** — registry provenance, name-squatting proximity,
   funding/sponsorship signals, pinned-version story, does it touch
   fund-moving or auth paths? Fund-adjacent deps require exact version pins
   and an SBOM row (docs/templates/sbom.md).

## Procedure

1. Fill the five criteria above with measured facts (versions, dates, sizes
   from the registry — never vibes).
2. Check the existing set first: `rg` the workspace package.json files and
   `docs/dependencies.md` to avoid overlapping admissions.
3. Verdict:
   - **Accept** → write the admission ADR via `write-adr` (template pins the
     format) and add the row to `docs/dependencies.md`.
   - **Accept-with-constraints** → same, constraints (pinning, isolation
     boundary, review date) in the ADR Decision section.
   - **Reject** → ADR only if the question will recur; otherwise record the
     reason in the PR discussion.
4. If admitted code will sit near money/keys (vault logic, operator wallet,
   signing), say so in the ADR and add the dependency-watch review cadence.

## Anti-patterns

- Admitting a micro-library for one function that fits in a utility file.
- Admitting "industry standard" without checking what we already use.
- Reviewing only the package, ignoring its transitive install scripts.
