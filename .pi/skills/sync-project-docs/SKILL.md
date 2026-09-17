---
name: sync-project-docs
description: >-
  Keep docs/README.md as the single index of the docs/ tree with a freshness
  section listing each document's last-verified date. Scope: the docs index
  and currency markers only — it MUST NOT touch AGENTS.md (that is
  skill-sync's job) and MUST NOT rewrite document content beyond the currency
  line.
trigger: "cuando regeneres el índice de docs o marques vigencia documental"
auto_invoke:
  - "regenerate the docs index"
  - "mark which docs are current or stale"
allowed-tools: Read Write Edit Glob Grep Bash
scope: shared
metadata:
  filePattern:
    - "docs/**"
  updated: "2026-08-30"
---

<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->

# Sync Project Docs — docs/README.md index + freshness

Maintain `docs/README.md`: one table per docs area, every file listed once,
each row carrying a freshness verdict. Index-only: this skill never edits
document bodies except the dated currency marker.

## Hard boundary

- **NEVER touches `AGENTS.md`** (root or nested) — that registry belongs to
  the `skill-sync` skill and its sentinel block.
- Never restructures folders or renames files; propose moves in the report
  instead.

## Procedure

1. **Enumerate** the tree:
   ```bash
   git ls-files 'docs/**/*.md' | sort
   ```
2. **Classify** each file into the index sections: architecture & stack,
   domain constitutions, security & compliance, ADRs (`docs/adr/`), runbooks
   (`docs/runbooks/`), templates (`docs/templates/`), planning & checklists,
   narratives/audits (`docs/adr/`, `docs/runbooks/`, `docs/templates/`, `docs/diagrams/`).
3. **Freshness verdict per file**: take the authoritative date with
   `git log -1 --format=%cs -- <path>` plus judgment — if the doc's factual
   claims are contradicted by current code, mark STALE; if checked and true,
   ensure it carries `> Currency: verified against codebase YYYY-MM-DD.`
   near the top (add/update only that line).
4. **Write `docs/README.md`** with:
   - H1 + one-line purpose of docs/.
   - One table per section: `| Document | What it covers | Last verified |`.
   - A "Stale / needs refresh" shortlist sorted by age, so the next reader
     knows where not to trust.
5. **Report** counts (indexed, fresh, stale) and any orphan files (in tree but
   unclassifiable) for human decision.

## Rules

- Every `.md` under `docs/` appears exactly once in the index; no phantom rows.
- Dates come from git or an explicit currency line — never invented.
- The index links by relative path so GitHub rendering works.
- Re-run after any commit that adds/removes docs files (cheap; keep it fresh).
