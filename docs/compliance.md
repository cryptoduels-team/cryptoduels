# Compliance Matrix — CryptoDuels

Scope: RGPD and EU Cyber Resilience Act (CRA) only. NIS2 is out of scope by
decision: a P2P dApp gaming platform is not a NIS2 essential/important entity;
re-assessment requires a new ADR (e.g. if the product moves into payments
infrastructure or identity brokerage). Template:
`docs/templates/compliance.md`. Advisory document — gaps are tracked, never
gated by this file.
Derived scaffolding from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md.

Last reviewed: 2026-08-31.

## RGPD

| # | Requirement | Control in CryptoDuels | Evidence | Status |
|---|---|---|---|---|
| R1 | Lawful basis and data minimization | Authentication stores only the wallet address (SIWE) and connection metadata; no name, email, or IP-based profiling in app data | `apps/worker/src/auth/siwe.ts`, `ws/` session handling | DONE |
| R2 | Right of access | Per-address off-chain state is small and enumerable (Redis session/queue keys, structured logs); on-chain history is public by design | `docs/STACK.md` (Redis usage), logging conventions in `apps/worker/AGENTS.md` | PARTIAL — no formal DSAR procedure yet |
| R3 | Right to erasure | Redis keys carry TTLs; sessions die with the connection; erasure = delete by address from Redis + log retention window. Chain history is immutable — lawful basis documented (contract performance), not contested | `docs/adr/0008-redis-fail-closed.md`, worker Redis conventions | PARTIAL — erasure runbook pending (see gap G1 below) |
| R4 | Data protection by design | Boundary validation at every surface; logs are structured and carry wallet address + action + tx hashes only — address is pseudonymous public-key data, kept purpose-bound | `packages/shared` Zod schemas, `data-validation-patterns`, logging rules in `apps/worker/AGENTS.md` | DONE |
| R5 | Breach notification within 72h | Incident-response severities + postmortem include an RGPD classification step | `docs/runbooks/`, skill `incident-response` | DONE (drill pending) |
| R6 | Records of processing activities | This document's data-flow section is the working register | below | PARTIAL — one flow recorded |

### Data flow register

**SIWE login.** Address + one-time nonce + signed message →
`apps/worker/src/auth/siwe.ts` verifies signature, domain, chainId, URI,
expiration → session keyed by address in Redis with TTL. Purpose:
authenticate. Basis: performance of a contract (the duel platform).
Transfer: none to third parties (RPC provider sees only tx data submitted
for the session). Retention: session lifetime + queue TTLs.

New processing activities (payments rails, KYC, marketing lists) require
adding a flow row here **and** revisiting lawful basis before shipping.

## EU Cyber Resilience Act

| # | Requirement | Control in CryptoDuels | Evidence | Status |
|---|---|---|---|---|
| C1 | Security by design (Annex I-1) | STRIDE threat model per release, secrets guards, fail-closed policies, circuit breakers | `docs/security/threat-model.md`, hooks-bridge (retirado con OpenCode 2026-09-09, ver `docs/HOOKS-INVENTORY.md`), ADR-0008 | DONE |
| C2 | No known exploitable vulnerabilities known at release (Annex I-2) | `pnpm audit --audit-level=moderate` per ship; dependency-watch hook flags package.json changes | `docs/PRE-MAINNET-CHECKLIST.md` A18, `hooks/dependency-watch.ts` | DONE |
| C3 | Vulnerability handling and disclosure (Annex I-3) | Security process and contact point defined; fixes ship under conventional-commit traceability | `docs/SECURITY.md` | PARTIAL — disclosure contact needs a published address before mainnet |
| C4 | SBOM | Generation procedure per workspace with CycloneDX; attaches to release artifacts | `docs/templates/sbom.md` | OPEN — first generation due before first release tag |
| C5 | Incident reporting to ENISA (24h/72h/14d) | Playbooks classify actively exploited vulnerabilities as reportable inside the postmortem | `docs/runbooks/`, skill `incident-response` | DONE (drill pending) |
| C6 | Updates over supported lifetime | Pinned stack with upgrade cadence documented; gentle-ai/hardhat/next upgrade paths covered by skills | `docs/STACK.md`, `next-upgrade` skill | DONE |

## Verdict

| Area | Verdict | Open gaps | Owner | Target |
|---|---|---|---|---|
| RGPD | Partial — posture strong, procedures thin | G1 DSAR/erasure procedure; R6 register completeness | owner | pre-mainnet |
| CRA | Partial — engineering done, paperwork thin | C3 published disclosure contact; C4 first SBOM run | owner | pre-mainnet |

Gaps here feed `docs/PRE-MAINNET-CHECKLIST.md` E-group items; closing them is
ordinary work, not a gate that this document itself applies.
