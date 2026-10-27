# Code Freeze Policy

> **Clase: N (norma)**

## Overview

A mandatory code freeze of **7 calendar days minimum** before any mainnet deploy
prevents logic changes from destabilizing the vault during the settlement window.

## When it applies

- Any `push` to `main` that carries a deploy tag or a release branch.
- Any PR targeting the release branch within 7 days of the planned deploy date.

## Rules

1. **No new game logic** — no new games, no changes to `GameResolver` or vault
   game type configuration.
2. **No dependency bumps** — no `pnpm install`, no lockfile changes.
3. **Only hotfixes** — critical security patches only, approved by at least one
   of the multisig owners.
4. **No feature branches** from `main` during freeze — all features must land
   on their own branches.

## Automated gates (CI)

These are the gates that must pass before a deploy. The third column is what the
gate actually does on this repository's only runner (self-hosted Windows, no
`pwsh`), measured 2026-09-27, because a gate that cannot run is not a gate:

| Gate | Workflow | Runs here? | Severity |
|------|----------|------------|----------|
| Contract tests | `contracts-tests.yml` | yes | blocking |
| Slither HIGH | `slither.yml` | yes | blocking |
| Aderyn HIGH | `aderyn.yml` | **no** — skipped, not passed | blocking where it can run |
| Secret scan | `secret-scan.yml` | yes | blocking |
| pnpm audit | `security-audit.yml` | yes | blocking |
| Semgrep OSS | `security-audit.yml` | yes | informational |
| BDD tests | `bdd.yml` | yes | blocking |
| E2E money paths | `e2e.yml` | yes | blocking |
| Subgraph unit tests | `subgraph.yml` | **no** — skipped, not passed | blocking where it can run |

Two of these are green here without having run, and both say so in their own logs:

- **Aderyn** publishes no Windows binary and crashes with `Fatal compiler bug!`
  while ingesting this project's ASTs on Linux (reproduced in WSL 2), so the job
  warns and skips. There is no second-opinion static analysis behind Slither
  until it runs on a Linux runner.
- **Subgraph `graph test`** cannot fetch a matchstick binary for `Windows_NT`.
  The step is now gated with `if: runner.os == 'Linux'`, so it is skipped visibly
  instead of failing behind `continue-on-error: true`.

The Echidna gate was retired: it never produced a result. See `odd/tasks/echidna-gate-never-ran.md`.

## Branch protection

- `main` requires at least **2 approvals** from team members.
- `main` requires **status checks** to pass before merge.
- `main` is **not force-pushable**.
- Push to `main` without an approved PR is **disabled**.

## Manual override

Only the multisig signers (Gnosis Safe owners) can override the code freeze
by explicitly approving a deploy after reviewing all security reports.

## What is not automated

- **The freeze window itself.** Nothing in CI detects that a change landed inside
  the seven days before a deploy; the rule is process, enforced by a human. There
  is no `workflow_run` fan-in and no pre-deploy gate, deliberately: a gate that
  waits for the other gates deadlocks a single-runner fleet, and this repository
  has one runner.
- **The deploy does not check the freeze or these gates.** `deploy-worker.yml`
  deploys the worker on its own triggers; nothing verifies the contract gates
  first. Read the table above as the set a release must have passed, not as a
  machine-enforced precondition.