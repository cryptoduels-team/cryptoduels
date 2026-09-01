# Runbook: Vercel Preview Build Cache Poisoned (pnpm .tools stub)

Severity: SEV3 by default; SEV2 if it blocks an urgent release preview.
Audience: whoever is paged. Executable at 3am: every step has an expected
output.

## Impact

Vercel preview deployments fail during `pnpm install` (~11s builds). No
production impact — the production build cache lineage is separate and was
never poisoned in the 2026-08-31 incident. Previews (PR reviews, post-merge
verification) are unavailable until mitigated.

## Detection

- Vercel deployments stuck in `● Error` with
  `errorMessage = Command "pnpm install" exited with 2` and build duration
  ≈ 11–14s (fails before the lockfile verification step).
- Build log shows the smoking gun:
  `/vercel/.local/share/pnpm/.tools/pnpm/12.1.0/bin/pnpm: line 4: syntax
  error near unexpected token ')'` followed by a fragment of pnpm's own help
  text (`pnpm's build under pnpm or Bun, or drop --ignore-scripts).`).
- Secondary: two consecutive preview failures for different branches while
  production deploys stay `● Ready`.

## Diagnosis (ordered)

1. Confirm the failing step is install (not build): check
   `errorMessage` via `GET /v13/deployments/<id>?teamId=<team>` (CLI auth at
   `%APPDATA%\com.vercel.cli\Data\auth.json`) or `vercel inspect <url> --logs`.
2. Is production `● Ready` while previews fail? If production also fails,
   escalate — the prod cache lineage is poisoned too and every deploy is at
   risk.
3. Did a `packageManager` version change in the root `package.json` recently?
   The poisoned artifact is the Vercel-managed pnpm install at
   `.tools/pnpm/<version>/bin/pnpm` — a stub left because Vercel installs
   tools with `--ignore-scripts` and pnpm 12 needs a postinstall to build its
   real binary.
4. Rule out repo causes: `vercel.json` present and valid strict JSON (no
   JSON5 comments — the builder rejects them with
   `Invalid vercel.json file provided`), `installCommand` ≤ 256 chars.

## Mitigation

**Case A — previews failing, production healthy (this incident):**

1. Verify `apps/web/vercel.json` exists with the corepack bootstrap
   `installCommand` (added by the 2026-08-31 fix). If it is present, the
   failure is a different one — go to Diagnosis step 1 with the new log.
2. If it is missing, restore it. The command does three things: installs
   pnpm via `corepack pnpm` (real binary, bypasses `.tools`), overwrites the
   poisoned stub with a shim that runs `exec corepack pnpm "$@"`, and smoke
   checks `pnpm --version`. Keep it under the 256-char schema limit.
3. Push and watch the preview build. Expected: install completes (~30s, log
   shows `Downloading the pnpm <version> binary`), then normal turbo build
   (~2–3min), deployment `● Ready`.

**Case B — cache donor deletion temptation (do NOT do this):**

Deleting Error deployments does NOT clear the build cache snapshot — Vercel
restores cache from a stored snapshot (id like `5Ba8wtMU...` in the build
log), not from your visible deployments. Verified in the incident: removing
6 Error donors changed nothing. The repo-side shim overwrite is the fix;
the dashboard's "Clear Build Cache" button is the fallback if you cannot
push the `vercel.json` fix.

**Case C — `vercel redeploy` returns 400:**

Known CLI defect (as of 2026-08-31): `Error: Invalid request: build should
NOT have additional property command`. Do not retry; trigger a fresh build
via a git push (empty commit is fine: `git commit --allow-empty`).

## Verification after fix

- Latest preview `● Ready` and `HTTP 200` on its URL.
- Build log contains `Done in <n>s using pnpm v<version>` after the corepack
  download, and NO `.tools` syntax error lines.
- Optional one-time diagnostic (only while first applying the fix): a build
  with `vercel.json` temporarily removed still fails — confirms the shim
  bootstrap is doing the work. Restore the file immediately after.

## Escalation

No owner escalation needed — this is tooling, not funds. If production
deploys also start failing (Case A step 2), treat as SEV2 and consider the
dashboard "Clear Build Cache" path in addition to the repo fix.

- Last tested: 2026-09-01 (live incident — Vercel preview chain fully
  recovered; see `postmortem-2026-08-31-vercel-preview-pnpm-cache.md`).
