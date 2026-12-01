---
name: incident-response
description: >-
  Operational incident response for CryptoDuels production: severity
  classification, escalation, and executable playbooks stored in
  docs/runbooks/ (one file per failure mode) plus the postmortem template.
  Scope: operational playbooks and
  postmortems — not error tracking / monitoring configuration (monitoring-observability skill owns tool setup).
trigger: "cuando ocurra un incidente en producción o escribas un postmortem"
auto_invoke:
  - "production is degraded, run the playbook"
  - "write the incident postmortem"
allowed-tools: Read Write Edit Glob Grep Bash
scope: shared
metadata:
  filePattern:
    - "docs/runbooks/**"
  updated: "2026-12-01"
version: "2026-12-01"
verified: "2026-12-01"
---

<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->

# Incident Response — playbooks and postmortems

Playbooks live in `docs/runbooks/`, one file per failure mode, written so a
tired human at 3am can execute them verbatim. The master index — severity
classification, incident roles, drill cadence, and the full catalog — is
`docs/runbooks/README.md`. Money-touching incidents get a
postmortem within 48h of resolution: start from
`docs/runbooks/postmortem-template.md` (the folder also holds environment setup guides
(`qa-saigon-railway-setup.md`), which are not incident playbooks but belong next to
the procedures they unblock.

## Severity and escalation

| Severity | Definition | Response | Escalation |
|---|---|---|---|
| SEV1 | Funds at risk or being lost (double payout, stuck USDC, wrong winner paid) | Immediate; freeze matchmaking via contract pause if divergence spreading; operator stops sending txs | Page owner immediately; on-chain actions require multisig (gnosis-safe-multisig) |
| SEV2 | Core flow degraded (matchmaking stalled, deposits not credited, WS auth down) | Within 30 min; follow matching playbook; status page honest | Owner + backup maintainer |
| SEV3 | Cosmetic/non-blocking (UI glitch, stale leaderboard) | Next business day; track as issue | Issue tracker only |

Rules: never improvise on-chain writes under pressure — every SEV1 action must
come from a playbook step or an explicit owner decision, logged. Announce
before pausing anything user-visible.

## Detection to escalation path

No SEV1 assumes a scheduled alert fired; detection can be a user report. The
paging path that exists today, per zone:

- **Worker (Railway)**: Axiom monitors defined in `ops/axiom-alerts.json`,
  applied and explained in `docs/runbooks/alerts-axiom.md`.
- **Web (Vercel)**: Vercel Alerts on the web layer. Since 2026-09 `Medium`/`High`
  alerts open an **Agent Investigation before notifying** (eats Vercel Agent
  credits; Observability Plus includes 10 investigations per billing cycle), and
  `incident.io` is a native destination with alert source and tags, so routing
  to the incident channel no longer needs a custom webhook.
  ([docs](https://vercel.com/docs/alerts/configure-alerts), updated 2026-09-16)

Configuring those monitors is out of scope here — `monitoring-observability`
owns the tool setup. This skill owns what you do once one fires.

## Third-party provider incident

When the incident originates outside our code (platform compromised, credentials
leaked upstream), the order is **contain then diagnose**: rotate the exposed
credentials before investigating, because diagnosis under a live credential is
theatre. Railway went through exactly this on 2026-10-21 (unauthorized access
to internal systems; ~1.85% of workspaces (~100k) with variables decrypted,
targeting AI provider keys — resulting in ~$740k of fraud against those
providers; official recommendation: rotate every sensitive credential created
before 21-oct — [final incident report](https://blog.railway.com/p/incident-report-october-security-incident)). Railway rebuilt build isolation per-VM in
two layers before restoring builds on 2026-10-22.
Two operational gotchas for CryptoDuels: builds were paused 2026-10-20 17:03 →
2026-10-22 22:49 and commits pushed during that window **did not deploy** —
after any platform-side incident, verify the worker actually runs the expected
SHA and redeploy manually if not ([Railway note on recovering failing
deploys](https://blog.railway.com/p/security-disclosure-recommendation-recover-failing-deploys)).
And the credential regeneration landed as [changelog #0313](https://railway.com/changelog/2026-10-23-october-21-security-incident)
(auto security patches; #0314 on 2026-10-30 redeploys after credential regeneration).
CryptoDuels surface for that blast radius: `docs/runbooks/railway-sealed-variables.md`
(what must be sealed and cannot be read back), `docs/runbooks/operator-wallet-custody.md`
(operator key rotation — a leaked platform credential is an SEV1), and
`docs/runbooks/redis-loss.md` (treat the Redis instance as lost, not as suspect).
Announce the rotation, and log every fund-adjacent step with `action`,
`playerId`, `amount`, `txHash`, `timestamp`.

## Playbook format (required sections)

```markdown
# Runbook: <failure mode>
Severity triggers · Detection (metrics/logs/alerts with exact queries)
· Diagnosis checklist (ordered commands) · Mitigation steps (numbered, each
with expected output + rollback) · Verification after fix · Escalation · Last tested date
```

## Current playbooks

The canonical catalog (severity, last-tested date, drill cadence) is the table in
`docs/runbooks/README.md`; that file wins on any discrepancy. The fund-touching
ones:

- **Operator wallet down / drained** (`docs/runbooks/operator-wallet-down.md`):
  detect via balance monitor + nonce queue stall → top up from treasury or
  rotate key per operator-wallet-management → drain stuck nonce queue → verify
  pending VRF callbacks resume.
- **VRF callback stuck** (`docs/runbooks/vrf-callback-stuck.md`): find
  unresolved requests (contract event vs fulfilled mapping) → check gas price
  floor post-L2 hardfork (`block.basefee + vrfGasPriceOffset`) → re-request or
  manual fulfill path → confirm DuelResolved emitted and workers notified.
- **VRF coordinator mismatch** (`docs/runbooks/vrf-coordinator-mismatch.md`):
  worker will not boot or stops signing because the VRF coordinator address
  differs from the deployed one — SEV1 at boot, SEV2 when signing is paused.
- **Safe emergency** (`docs/product/SAFE-RUNBOOK.md`): owner compromised or a
  malicious upgrade pending — SEV1, multisig flow.
- **Redis loss** (`docs/runbooks/redis-loss.md`): SEV2 base, SEV1 under the §1
  condition; replay from chain per `duel-state-recovery` rather than trusting
  whatever survived.
- **Mass duel cancel** (`docs/runbooks/mass-cancel.md`): identify cohort by
  block window → verify cancelDuel eligibility per contract rules (cancel is
  never paused) → refunds land exactly once (idempotency by txHash:logIndex) →
  communicate to affected players.
- **Bot consent flip** (`docs/runbooks/bot-consent-flip.md`): flip `BOT_CONSENT_ENABLED=true` in production after the pre-flip checklist is green (Property #8 consent gate) → validate the paired-consent flow.
- **Vercel preview build cache poisoned** (`docs/runbooks/vercel-preview-build-cache.md`): preview deploys fail during `pnpm install` (~11s builds, poisoned `pnpm .tools` stub) → flush the preview cache and rebuild. SEV3 (SEV2 if it blocks an urgent release preview); the production build cache lineage is separate.
- **Duel expiration** (`docs/runbooks/duel-expiration.md`): ACTIVE duel that never resolves past `duelExpirationBlocks` (~4h) → permissionless `expireDuel` refund via the ops tool (`--scan` first, `--execute` requires director authorization); manual fallback only after the worker reaper failed. SEV2 per duel / SEV3 when automated.
- **Engine detection calibration exit** (`docs/runbooks/engine-detection-calibration.md`): leave shadow mode (`ENGINE_CALIBRATION_MODE=false`) only after thresholds are calibrated on real player data → deploy → 48h watch; rollback flips the flag back (default is shadow). SEV3 operational, product-decision gated.
- **Stockfish provisioning** (`docs/runbooks/stockfish-provisioning.md`): pinned binary + SHA-256 manifest; build fails on hash mismatch, runtime probe degrades detection to OFF without blocking startup. SEV3 infrastructural.

## Postmortems

Template: `docs/runbooks/postmortem-template.md`. Blameless, timeline-driven,
root cause + action items with owners — the method follows SRE Workbook
[Postmortem Culture](https://sre.google/workbook/postmortem-culture/) (blameless,
single owner, preventive P0/P1 action items, broad sharing), re-verified 2026-12-01. Every fund-moving SEV1/SEV2 gets one;
link it from `docs/product/PRE-MAINNET-CHECKLIST.md` when it exposes a gap.
Capture **MTTD** (first symptom to first alert) and **MTTR** (start to mitigated)
in the UTC timeline, and update the runbook you actually used while the pain is
fresh — a postmortem that leaves the runbook untouched will be repeated.

## Regulatory hooks

RGPD breach (personal data leak — session store, logs with addresses beyond
public chain data): 72h notification duty — see `docs/compliance.md` R5.
CRA actively-exploitable vulnerability: reportable — see compliance C5. Both
classifications happen inside the postmortem, not after it.
