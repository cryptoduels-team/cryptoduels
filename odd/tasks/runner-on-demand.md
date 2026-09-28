# Feature: On-demand CI runners (zero idle cost)

**Created:** 2026-09-28
**Branch:** `fix/deploy-worker-path`
**Status:** in progress
**Decision recorded:** the single Linux job moves to GitHub-hosted `ubuntu-latest`
(director decision, 2026-09-28, option "ubuntu-latest (hosted) — recomendado").

## Why

Both runners were provisioned 24/7 on a personal workstation. The director's
constraint: a runner must be **on only while CI needs it, headless (no windows)**
and off otherwise — constant idle consumption on a machine used for gaming and
media is waste, and a permanently available execution environment is also a
security surface.

Research (primary sources, 2026-09-28):

- GitHub Docs, *Self-hosted runners reference*: "GitHub recommends implementing
  autoscaling with **ephemeral** self-hosted runners; autoscaling with
  **persistent** self-hosted runners is not recommended. In certain cases, GitHub
  cannot guarantee that jobs are not assigned to persistent runners while they
  are shut down."
- Same doc: "If the runner doesn't pick up the assigned job within **60 seconds**,
  the job is re-queued" — stopping a runner is recoverable, not job-losing.
- Same doc: a runner that is >30 days behind on updates stops receiving jobs;
  the listener self-updates on job assignment or within a week of release.
- No first-party "stop after the current job" exists (open requests:
  actions/runner#559, #2190, #2582); the community drains by label removal or by
  watching `_diag/Worker_*` mtimes.
- Workload split measured in this repo: **19 jobs `[self-hosted, Windows]` vs
  1 job `[self-hosted, Linux]`** (the subgraph matchstick gate).
- Billing for hosted minutes is **not verifiable non-interactively** with the
  current token (`gh api /settings/billing/actions` → 404; needs
  `gh auth refresh -s user`). Recorded, not assumed.

## Design

1. **Linux job → hosted.** `.github/workflows/subgraph.yml` `graph-test-linux`
   runs on `ubuntu-latest`, install `libpq5` (the one dependency the WSL image
   needed) with passwordless sudo, drop the `vars.LINUX_RUNNER` gate. The WSL
   runner `LINUX-RUNNER-1` and the repo variable are removed.
   Restorable: one line back to `[self-hosted, Linux]` plus a fresh runner.
2. **Windows runner → on-demand daemon.** `scripts/runner-on-demand.mjs`
   (Node, zero dependencies):
   - polls GitHub (via `gh`, which owns auth + token refresh, so the daemon
     stores **no secret**) every 20 s for jobs whose labels include
     `[self-hosted, Windows]`;
   - starts `C:\actions-runner\run.cmd` hidden (`windowsHide`) when work is
     waiting and the listener is not running;
   - stops `Runner.Listener.exe` only after a grace window with no pending work,
     the runner not busy, and an immediate re-check before the kill (the 60 s
     re-queue rule covers the residual window);
   - runs at **BelowNormal** priority so a CI job never starves the interactive
     session;
   - auto-starts at logon via a **Startup-folder `.lnk`** (no admin: `schtasks
     /sc onlogon` returns Access denied without elevation — measured);
   - logs to `%LOCALAPPDATA%\runner-on-demand\daemon.log` with rotation.

## Tasks

- [ ] T1 — Move `graph-test-linux` to `ubuntu-latest`: `runs-on`, `libpq5` apt
      step, remove the `if:` gate, rewrite the comment block so it no longer
      describes a kill switch that no longer exists.
- [ ] T2 — Implement `scripts/runner-on-demand.mjs`: poll → start (hidden,
      BelowNormal) → busy tracking → idle grace → confirmed stop; `--status`,
      `--install`, `--uninstall`; single-instance lock; log rotation.
- [ ] T3 — Update `docs/runbooks/ci-runners.md`: the Linux-runner provisioning
      sections are superseded (keep the WSL-collision lesson and the Aderyn
      finding, mark the provisioning path as retired), add the on-demand daemon
      section (install, verify, troubleshoot, uninstall).
- [ ] T4 — Repo cleanup: delete the `LINUX_RUNNER` repository variable and
      unregister `LINUX-RUNNER-1` (both authorized by T1's decision).
- [ ] T5 — Verify: actionlint clean, `node --check`, `pnpm lint` exit 0,
      `--status` reports correctly, end-to-end proof that the daemon starts the
      runner for a real push and stops it after CI drains.
- [ ] T6 — Native review of the work-unit commit, acknowledge, push.

## Evidence log

- `schtasks /sc onlogon` without elevation → `Error: Acceso denegado`.
- Session is not elevated (`ELEVATED=no`).
- `scripts/` holds the repo's existing PowerShell helpers (`ci-run.ps1`,
  `fix-game.ps1`) and `.mjs` checkers — the daemon belongs there.
