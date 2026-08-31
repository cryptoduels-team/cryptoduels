<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# Compliance matrix — <scope>

Scope: RGPD (EU data protection) and EU Cyber Resilience Act (CRA) only.
NIS2 is out of scope by decision: a P2P dApp gaming platform is not an
essential/important entity under NIS2 sectors. Last reviewed <YYYY-MM-DD>.

## RGPD

| # | Requirement | Control in CryptoDuels | Evidence | Status |
|---|---|---|---|---|
| R1 | Lawful basis and minimal data | Auth stores only wallet address (SIWE), no name/email; RNS names resolved on demand, not persisted | `apps/worker/src/auth/` session store | ☐ |
| R2 | Right of access | On-chain addresses are public; off-chain session data exportable per address | worker data-access runbook | ☐ |
| R3 | Right to erasure | JWT/session and Redis keys deletable by address; on-chain history is immutable (documented, lawful basis: contract performance) | `docs/SECURITY.md`, Redis TTLs | ☐ |
| R4 | Data protection by design | Boundary validation, no PII in logs (structured logs carry address + action only) | hooks-bridge logging rules | ☐ |
| R5 | Breach notification (72h) | Incident-response runbook with severity/escalation path | `docs/runbooks/` | ☐ |
| R6 | Records of processing | This document lists processing purposes per data category | this file | ☐ |

Data-flow example (fill one per processing): SIWE login — address + signed
message → worker verifies signature → session JWT (address claim) in Redis
with TTL. Purpose: authenticate. Basis: contract performance. Retention:
session lifetime. No third-party transfer except RPC provider (tx submission).

## EU Cyber Resilience Act

| # | Requirement | Control in CryptoDuels | Evidence | Status |
|---|---|---|---|---|
| C1 | Security by design (Annex I-1) | threat model per release, secrets guards, fail-closed policies | `docs/security/threat-model.md`, ADR-0008 | ☐ |
| C2 | No known exploitable vulnerabilities at release (Annex I-2) | `pnpm audit` gate per ship + dependency-watch hook (PRE-MAINNET-CHECKLIST A18) | CI workflow, hooks-bridge | ☐ |
| C3 | Vulnerability handling and disclosure (Annex I-3) | security process + disclosure point of contact | `docs/SECURITY.md` | ☐ |
| C4 | SBOM for the product | generated per workspace, retained with releases | `docs/templates/sbom.md` output | ☐ |
| C5 | Incident reporting to ENISA (24h/72h/14d) | incident-response playbook classifies reportable events | `docs/runbooks/` | ☐ |
| C6 | Updates for supported lifetime | dependency upgrade cadence, documented support window | `docs/STACK.md` | ☐ |

## Verdict

| Area | Verdict | Gaps to close | Owner | Target |
|---|---|---|---|---|
| RGPD | <compliant / partial / gaps> | <list> | <name> | <date> |
| CRA | <compliant / partial / gaps> | <list> | <name> | <date> |

Advisory document: gaps listed here are tracked as issues; this matrix never
blocks a pipeline by itself.
