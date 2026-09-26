# Code Freeze Policy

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

The following CI checks MUST pass before any deploy:

| Gate | Workflow | Severity |
|------|----------|----------|
| Contract tests | `contracts-tests.yml` | blocking |
| Slither HIGH | `slither.yml` | blocking |
| Aderyn HIGH | `aderyn.yml` | blocking |

| Secret scan | `secret-scan.yml` | blocking |
| pnpm audit | `security-audit.yml` | blocking |
| Semgrep OSS | `security-audit.yml` | informational |
| BDD tests | `bdd.yml` | blocking |
| E2E money paths | `e2e.yml` | blocking |

The Echidna gate was retired: it never produced a result. See `odd/tasks/echidna-gate-never-ran.md`.

## Branch protection

- `main` requires at least **2 approvals** from team members.
- `main` requires **status checks** to pass before merge.
- `main` is **not force-pushable**.
- Push to `main` without an approved PR is **disabled**.

## Manual override

Only the multisig signers (Gnosis Safe owners) can override the code freeze
by explicitly approving a deploy after reviewing all security reports.