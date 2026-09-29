# Feature: CI on the GitHub free tier, one sweep every 4 days

**Created:** 2026-09-28 (second half of the runner work, after the director's change of plan)
**Branch:** `fix/deploy-worker-path`
**Status:** in progress

## Decision record (director, 2026-09-28)

1. **ZERO LOCAL INFRASTRUCTURE (supersedes earlier decision)**: no self-hosted
   runners, no WSL, no daemon; all CI on GitHub-hosted Free-plan runners. The
   4-day cadence and the schedule-only guards remain. This supersedes decision #1
   above ("deploys stay self-hosted") and all prior runner decisions. Machine
   cleanup underway: `CHRISTIAN-W11` runner being unregistered, WSL distros
   removed, startup shortcut deleted.
2. **All CI checks move to GitHub-hosted `ubuntu-latest`** (free tier, Linux x1
   multiplier), replacing every `[self-hosted, Windows]` job. `deploy-worker.yml`
   is no longer an exception: it also runs on `ubuntu-latest`.
3. **CI runs only on a 4-day schedule.** Every other attempt must be blocked so it
   cannot be launched by mistake.
4. **WSL is removed from the machine** (explicit order: "no quiero WSL en mi equipo,
   eliminalo"). After migration nothing needs it: slither and aderyn run natively
   on Linux runners.

### 2026-09-28 (tercer mensaje): deploys regresan a integraciones (modelo de agosto)

- `deploy-worker.yml` se elimina. Los deploys regresan al modelo de agosto:
  Railway → GitHub→Railway integration, Vercel → integración Vercel.
- `CHRISTIAN-W11` se desregistra y `C:\actions-runner` se borra directamente,
  **sin** fallback transitorio.
- No queda ningún runner self-hosted en el repositorio.
- **Caveat Railway:** la integración se encontró previamente no confiable (saltó
  deploys, 234 commits atrasados). El director debe confirmar en el dashboard de
  Railway que **Auto-deploy está habilitado** para el servicio worker.

## Research findings used (2026-09-28)

- **Cron is best-effort**: GitHub documents 5–30 minute delays; 2026 community
  reports show hours (this repo measured it today: `property-tests` cron `0 3 * * *`
  actually ran at 09:29Z, 6.5 h late). Cadence, not precision, is the contract.
- **Do not schedule on minute 0** (peak load); use an off-minute.
- **`schedule` only fires from the default branch** (`main` here) — correct for a
  periodic health sweep.
- A widely shared 2026 article claims `schedule` is disabled on Free private
  repos. **Empirically refuted for this repository**: `gh run list --event schedule`
  shows real scheduled runs today (Secret Scan 11:40Z, BDD Mutation 10:28Z,
  Property Tests 09:29Z).
- **Billing model:** the trigger never consumes quota, the runner does. Self-hosted
  is always free; hosted draws from the 2,000 included minutes/month (Linux x1,
  Windows x2). Measured full-sweep job time today ≈ 22 min → ≈ 35–45 hosted min
  with the Windows multiplier → ≈ 280–360 min/month for 8 sweeps (14–18 % of quota).
- **BLOCKER, account owner:** hosted runs currently fail before the first step with
  GitHub's annotation "recent account payments have failed or your spending limit
  needs to be increased". The migration below is ready, but the sweep stays red
  until Billing & plans is fixed. Self-hosted deploys are unaffected.

## Design

Per check workflow (15 files; `deploy-worker.yml` is the exception):

- `on:` = `schedule` (4-day cadence, staggered off-minute) + existing `push` /
  `pull_request` (kept so attempts stay **visible**) + `workflow_dispatch`.
- Job guard matrix:
  - every real job: `if: github.event_name == 'schedule'` → on push/PR every job is
    **skipped** (skipped jobs get no runner and cost **0 minutes**), which keeps the
    repo's "skipped, never silent green" doctrine and makes the block explicit;
  - one `policy-guard` job `if: github.event_name == 'workflow_dispatch'` that runs
    on `ubuntu-latest` and **fails on purpose** with the policy message → a manual
    attempt is answered with a red check (≈1 min, only when someone actually tries).
- `runs-on: ubuntu-latest` on all check jobs (Linux x1). Any `shell: powershell`
  step becomes `bash` or `pwsh`; any `wsl -d Ubuntu ...` invocation becomes the
  native Linux command (slither/aderyn have official Linux binaries).
- Existing daily/weekly crons fold into the same 4-day slot so nothing runs between
  sweeps.
- Explicit removal of the push/PR regression signal: the reliability contract
  (a verification run on every push and pull request) is **intentionally removed**
  by this design — director decision, 2026-09-28, re-confirmed when the review
  flagged it. Nothing executes between sweeps, and while the billing blocker
  stands nothing executes at all. The trade-off and its escape hatch are
  documented in `docs/runbooks/ci-runners.md`, section "Riesgo aceptado:
  latencia de verificación".

`deploy-worker.yml`: triggers unchanged (push to main), `runs-on` changed from
`[self-hosted, Windows, windows-local]` to `ubuntu-latest`. Railway CLI Linux
binary instead of Windows.

## Tasks

- [ ] T1 — Migrate the 15 check workflows: triggers, guards, `ubuntu-latest`,
      native Linux for the WSL-invoked tools (slither, aderyn), powershell steps.
- [ ] T2 — Update `docs/runbooks/ci-runners.md`: new cadence policy, quota math,
      why self-hosted survives only for deploys, WSL removal.
- [ ] T3 — Verify: `actionlint` clean on all workflows, no `[self-hosted` left
      outside `deploy-worker.yml`, no `wsl` references left, `pnpm lint` at baseline.
- [ ] T4 — Native review, acknowledge, push (one work-unit commit).
- [x] T5 — Machine cleanup (authorized explicitly): superseded by decision #1.
      The daemon (`scripts/runner-on-demand.mjs`) was deleted (file removed).
      `CHRISTIAN-W11` runner is being unregistered from GitHub Actions as part
      of machine cleanup. `LINUX-RUNNER-1` and WSL distros (`UbuntuRunner`,
      `Ubuntu`) are being removed.
- [ ] T6 — Report: billing blocker, cron delay expectation, how to trigger the sweep
      manually once billing is fixed (dispatch is blocked by design; see note below).
      NOTE: billing and cron delay are now fully documented in `docs/runbooks/ci-runners.md`.

## Notes / open follow-ups

- Manual dispatch is blocked by the guard on purpose; if the director ever needs an
  out-of-cadence run, the guard message says exactly which line to flip.
- The on-demand daemon (`scripts/runner-on-demand.mjs`) was deleted by decision #1.
  `CHRISTIAN-W11` is being unregistered from GitHub Actions; no wake-up needed.
- Review history for this change: lineage `review-6231adc7d83b0363` (high tier, 4
  lenses) required a correction for `R3-001` (checkout pin truncated to 39 hex chars
  in `e2e.yml`) and `R4-ci-gates-schedule-only` (schedule-only gating means zero
  push/PR verification and up to 4-day regression latency — accepted by the director
  and documented in the runbook). The corrections were applied within the 24-line
  plan (17 used) and amended into the commit, but the targeted validator escalated
  (`native_stop_required`, cause `targeted_validator_rejected`), so that transaction
  ended terminal without approval; a fresh review transaction was chosen instead.
- **T5 sequencing (R3/R4) — SUPERSeded:** `CHRISTIAN-W11` ya no necesita quedarse
  registrado como fallback transitorio. Se desregistra y borra `C:\actions-runner`
  directamente con este cambio (tercer mensaje, deploys regresan a integraciones).
- Pre-existing follow-up (NOT introduced by this change): `e2e.yml` job
  `visual-baselines` pins `actions/checkout@11d5960a326750d5838078e36cf38bb85af677262`,
  which is **41 hex characters** — already invalid in the base revision. The job is
  reported as `skipping` so it has never executed. Either restore the real 40-char
  upstream SHA or drop the pin; do it as its own change with evidence of the correct
  ref.
- **Work-unit evidence (2026-09-28, both pushed):**
  - `c11e74cb` "ci(repo): centralize the policy guard with the quota reasoning":
    reusable `.github/workflows/_policy-guard.yml` called by all 15 check
    workflows (single source of truth; message carries the quota math and the
    runbook pointer). Review lineage `review-92dbdf0c26a63807` (high tier, 4
    lenses) required one bounded correction — the refactor had dropped
    `if: github.event_name == 'workflow_dispatch'` from the 15 callers, which
    all four lenses proved would fail every run including the 4-day schedule.
    Plan 17 lines / 16 used (15 caller gates + defense-in-depth inside the
    guard), targeted validator approved, authority burned, pushed.
  - `5a339c94` "ci(repo): enable corepack, pnpm cache and job timeouts": the
    official `ubuntu-24.04` runner-image README lists Node 22 + npm but **no
    pnpm**, so every `Verify pnpm` step would have failed on the first hosted
    sweep with "pnpm is not on PATH". `corepack enable` now precedes the first
    pnpm use in all 12 pnpm workflows (resolves the `packageManager` pin
    pnpm@12.5.1 deterministically — immune to image drift), every pnpm
    `setup-node` step caches the pnpm store (direct minute savings against the
    2,000-min quota), and `bdd.yml` gained the `timeout-minutes` parity the
    other workflows already had. Review lineage `review-a6121791cd309f9c`
    (high tier, 4 lenses) approved on first pass (5 advisory findings only),
    authority burned, pushed.
- **Billing snapshot (2026-09-28, `GET /users/cryptoduels-team/settings/billing/usage`):**
  Jun 506 / Jul 919 / Aug 2,742 / **Sep 2,424.5 min vs 2,000 free (121%)** —
  hosted runs stay blocked until the Oct 1 reset. The 4-day staggered cadence
  projects ~280-360 min/month (14-18%), i.e. the previous burn rate was 6-7x
  what the cadence costs. GitHub emails usage alerts at 90% and 100% of the
  included allowance (Settings → Billing → budgets/alerts) — recommended so the
  exhaustion is never silent again.
