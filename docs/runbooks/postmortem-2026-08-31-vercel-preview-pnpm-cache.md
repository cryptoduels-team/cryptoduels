# Postmortem: Vercel preview builds broken by poisoned pnpm tool cache

Date: 2026-08-31 · Author: Chris · Reviewers: — · Status: SHIPPED
Severity: SEV3 · Detection: own observation (post-merge preview check)
Fund impact: none · Duel impact: 0

## Summary

For at least 11 hours every Vercel preview deployment failed during
`pnpm install` (~11s builds, exit 2) because Vercel's pnpm 12.1.0 tool
install — kept in the preview build-cache snapshot — contained a corrupted
shell stub instead of the real binary. Production was never affected (its
cache lineage is separate). The fix is a repo-side `vercel.json`
`installCommand` that installs pnpm via corepack and overwrites the poisoned
stub with a working shim on every build; no dashboard action was needed.

## Impact

| Dimension | Number |
|---|---|
| Player funds locked / lost / mis-paid | 0 |
| Duels affected | 0 |
| Duration (start → fully mitigated) | 11h55m (first failure ~12:45 UTC → all-clear 00:40 UTC) |
| RGPD classification (personal-data breach?) | no |
| CRA classification (actively exploited vuln?) | no |

Preview deployments for all branches failed; PR review and post-merge
preview verification were blind during the window. Production deploys
(3 × `● Ready`, including the PR #1125 post-merge build) were unaffected.

## Timeline (UTC)

| Time | Event | Source |
|---|---|---|
| 08-31 ~11:45 | Production deployment `ey5gblqoz` fails (later recovered by next prod build) | Vercel deployments list |
| 08-31 ~12:45 | First observed preview failure `7qtuf678q` (`pnpm install` exit 2) | Vercel deployments list |
| 08-31 21:54 | PR #1125 merged; production `8qimkw5oz` Ready; post-merge preview `cyd4g4c62` fails | Vercel deployments list |
| 08-31 ~22:45 | Incident registered (#4706); enforce-skills pipeline starts | Engram |
| 08-31 23:04 | Probe with JSON5 comments in `vercel.json` rejected: `Invalid vercel.json file provided` | Deployment `js0jdnpiv` log |
| 08-31 23:38 | `corepack enable pnpm` probe fails — it internally executes the poisoned stub | Deployment `ipxsr8q8w` log |
| 08-31 23:46 | `corepack pnpm install` works (28.9s) but shim target dir missing: `No such file or directory` | Deployment `r29o5hhad` log |
| 08-31 ~23:55 | `installCommand` over 256 chars rejected by schema | Deployment `rg2omcadx` error |
| 09-01 00:04 | Fix lands: corepack install + `mkdir -p` shim overwrite + `pnpm --version` smoke check → preview `● Ready`, HTTP 200 | Deployment `9nrr3ch4a` |
| 09-01 ~00:20 | Control build without `vercel.json` fails — proves cache does not self-heal and fix must stay | Deployment `lu9k10ru2` |
| 09-01 00:31 | Fix re-applied permanently → preview `● Ready` | Deployment `7htuvqow3` |
| 09-01 ~00:40 | 8 orphaned Error deployments deleted; all-clear | Vercel deployments list |

## Root cause

1. **Symptom**: every preview build died in ~11s with `Command "pnpm install"
   exited with 2`. The failing binary was
   `/vercel/.local/share/pnpm/.tools/pnpm/12.1.0/bin/pnpm`.
2. **Mechanism**: Vercel installs the toolchain pinned by
   `package.json#packageManager` into its builder's `.tools` directory using
   `--ignore-scripts` (supply-chain hardening). pnpm 12 relies on a
   postinstall step to produce its real binary; with scripts suppressed the
   `bin/pnpm` file is left as a text stub — a fragment of pnpm's own error
   message (`pnpm's build under pnpm or Bun, or drop --ignore-scripts).`)
   that bash cannot execute.
3. **Persistence**: the corrupted `.tools` tree lives inside the per-
   environment **build-cache snapshot**, so every preview build restored it.
   Deleting the failed deployments does not touch the snapshot (verified).
   Production recovered independently because its cache lineage was healthy.
4. **Why the fix works**: `corepack pnpm` downloads the genuine binary from
   npm (bypassing `.tools` entirely). The `installCommand` then overwrites
   the stub at its exact PATH location with
   `exec corepack pnpm "$@"` (idempotent, creates the dir if missing), so
   both the install step and every bare `pnpm` inside `turbo run build`
   resolve to the real pnpm.

## What went well / What went badly

- ✅ Production chain never affected; player funds and contracts untouched.
- ✅ Full diagnosis and fix achieved through build logs and the REST API —
  no dashboard dependency.
- ✅ Corepack binary download worked on the first attempt, giving a clean
  bypass path.
- ❌ ~11 hours of broken previews went unnoticed until a manual post-merge
  check — preview health has no alert.
- ❌ Two probe builds were wasted on JSON5 comments in `vercel.json`
  (Vercel docs imply JSONC support; the builder rejects it).
- ❌ `vercel redeploy` (400) and the 256-char `installCommand` schema limit
  are undocumented obstacles discovered during mitigation.

## Action items

| # | Action | Type | Owner | Due | Linked issue/PR |
|---|---|---|---|---|---|
| 1 | Keep `apps/web/vercel.json` corepack shim bootstrap as permanent build repair | fix | chris | done | this PR |
| 2 | Runbook `vercel-preview-build-cache.md` with detection/diagnosis/mitigation | doc | chris | done | this PR |
| 3 | If Vercel ships a builder fix for pnpm 12 tool installs, evaluate removing `vercel.json` | doc | chris | on notice | — |
| 4 | Preview health: check latest preview state after each merge until an automated alert exists | process | chris | ongoing | — |

Not fund-touching: no invariant/test action item required.

## Update other documents

- [x] `docs/runbooks/vercel-preview-build-cache.md` — created from this event.
- [ ] `docs/security/threat-model.md` — no new threat (platform tooling, no
  trust boundary crossed).
- [ ] `docs/compliance.md` — no classification change.
- [ ] `docs/PRE-MAINNET-CHECKLIST.md` — no gap exposed.
