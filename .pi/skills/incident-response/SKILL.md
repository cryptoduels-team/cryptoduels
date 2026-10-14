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
  updated: "2026-10-12"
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

## Playbook format (required sections)

```markdown
# Runbook: <failure mode>
Severity triggers · Detection (metrics/logs/alerts with exact queries)
· Diagnosis checklist (ordered commands) · Mitigation steps (numbered, each
with expected output + rollback) · Verification after fix · Escalation · Last tested date
```

## Current playbooks

- **Operator wallet down / drained** (`docs/runbooks/operator-wallet-down.md`):
  detect via balance monitor + nonce queue stall → top up from treasury or
  rotate key per operator-wallet-management → drain stuck nonce queue → verify
  pending VRF callbacks resume.
- **VRF callback stuck** (`docs/runbooks/vrf-callback-stuck.md`): find
  unresolved requests (contract event vs fulfilled mapping) → check gas price
  floor post-L2 hardfork (`block.basefee + vrfGasPriceOffset`) → re-request or
  manual fulfill path → confirm DuelResolved emitted and workers notified.
- **Mass duel cancel** (`docs/runbooks/mass-cancel.md`): identify cohort by
  block window → verify cancelDuel eligibility per contract rules (cancel is
  never paused) → refunds land exactly once (idempotency by txHash:logIndex) →
  communicate to affected players.
- **Bot consent flip** (`docs/runbooks/bot-consent-flip.md`): flip `BOT_CONSENT_ENABLED=true` in production after the pre-flip checklist is green (Property #8 consent gate) → validate the paired-consent flow.
- **Vercel preview build cache poisoned** (`docs/runbooks/vercel-preview-build-cache.md`): preview deploys fail during `pnpm install` (~11s builds, poisoned `pnpm .tools` stub) → flush the preview cache and rebuild. SEV3 (SEV2 if it blocks an urgent release preview); the production build cache lineage is separate.
- **Duel expiration** (`docs/runbooks/duel-expiration.md`): ACTIVE duel that never resolves past `duelExpirationBlocks` (~4h) → permissionless `expireDuel` refund via the ops tool (`--scan` first, `--execute` requires director authorization); manual fallback only after the worker reaper failed. SEV2 per duel / SEV3 when automated.
- **Engine detection calibration exit** (`docs/runbooks/engine-detection-calibration.md`): leave shadow mode (`ENGINE_CALIBRATION_MODE=false`) only after thresholds are calibrated on real player data → deploy → 48h watch; rollback flips the flag back (default is shadow). SEV3 operational, product-decision gated.
- **Stockfish provisioning** (`docs/runbooks/stockfish-provisioning.md`): pinned binary + SHA-256 manifest; build fails on hash mismatch, runtime probe degrades detection to OFF without blocking startup. SEV3 infrastructural.
- **Emergency vault pause** (`docs/runbooks/emergency-pause.md`): exploit active, critical vulnerability, or anomalous worker behavior → deploy admin-pause via multisig (`pause()` blocks deposits + createDuel; withdraw/cancel remain active via CEI pattern) → verify safe paths → investigate root cause → unpause after fix. SEV1 by default, requires Gnosis Safe DEFAULT_ADMIN_ROLE. Last tested 2026-10-05 (tabletop).

## Postmortems

Template: `docs/runbooks/postmortem-template.md`. Blameless, timeline-driven,
root cause + action items with owners. Every fund-moving SEV1/SEV2 gets one;
link it from `docs/product/PRE-MAINNET-CHECKLIST.md` when it exposes a gap.

## Regulatory hooks

RGPD breach (personal data leak — session store, logs with addresses beyond
public chain data): 72h notification duty — see `docs/compliance.md` R5.
CRA actively-exploitable vulnerability: reportable — see compliance C5. Both
classifications happen inside the postmortem, not after it.
