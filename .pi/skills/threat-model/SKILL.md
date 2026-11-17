---
name: threat-model
description: >-
  Author STRIDE threat models for the CryptoDuels stack using
  docs/templates/threat-model.md and the six trust boundaries (browser↔Next,
  browser↔worker WS, worker↔Redis, worker↔Ronin RPC+operator wallet,
  user↔contracts, frontend↔on-chain), producing docs/security/threat-model.md.
  Scope: STRIDE document authoring for this stack — not running the audit
  toolchain (self-security-audit) and not contract-level deep review
  (contract-security). Advisory only — produces documents, never blocks or
  gates any pipeline or review.
trigger: "cuando modelices amenazas STRIDE o actualices el threat model del sistema"
auto_invoke:
  - "update the STRIDE threat model"
  - "model threats for this feature before building it"
allowed-tools: Read Write Edit Glob Grep
scope: shared
metadata:
  filePattern:
    - "docs/security/**"
    - "docs/templates/threat-model.md"
  updated: "2026-11-17"
---

<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->

# Threat Model — STRIDE authoring for CryptoDuels

Produce or refresh `docs/security/threat-model.md` from
`docs/templates/threat-model.md`. The output is a living document plus a gap
checklist — it informs, it never gates.

## Non-gating contract

- Output is a Markdown document and a gap table; gaps become follow-up issues
  or checklist rows owned by humans.
- This skill MUST NOT emit deny/fail verdicts, MUST NOT block CI, merges, or
  reviews, and MUST NOT be wired into hooks-bridge as a gate. Enforcement
  belongs to dedicated hooks (secrets-guard, destructive-command-guard), not
  to this document.

## When to run

- New game type, new fund flow, new external integration, or infra move
  (RPC provider, Redis topology, wallet custody).
- Quarterly refresh, or when `docs/product/PRE-MAINNET-CHECKLIST.md` security items
  are re-scored.

## Procedure

1. **Inventory assets** using the template table: user USDC balances,
   private keys (custody: user-side only), SIWE identity data (RGPD-relevant),
   duel state, operator hot wallet, reputation.
2. **Check for new trust surfaces:** any new CLI tool, operator script, or
   contract-level permissionless entrypoint that was not present in the
   previous model. Example: the `expire-duel` CLI (`contracts/scripts/`)
   adds the operator-wallet-as-fund-moving-channel surface; the
   `expireDuel()` function on CryptoDuelsVault is NEVER paused and
   permissionless (any account can trigger a full refund, v11 on Saigon).
   If a new surface exists, note it as an additional boundary or as an
   extension of an existing boundary (e.g., worker ↔ Ronin RPC now includes
   the operator's `expireDuel` path).
3. **Walk the six trust boundaries** of this stack:
   - browser ↔ Next.js (HTTP/RSC)
   - browser ↔ worker WebSocket (SIWE session)
   - worker ↔ Redis (shared mutable state)
   - worker ↔ Ronin RPC + operator wallet (fund-moving writes; now includes
     the operator's `expireDuel` CLI path — never paused, permissionless)
   - user wallet ↔ contracts (approvals, deposits, claims; includes
     `expireDuel()` — permissionless full refund, NEVER paused, v11)
   - frontend ↔ on-chain events (result verification path)
4. **Apply STRIDE per boundary.** For each cell ask what already mitigates it
   — cite real repo evidence: hooks-bridge guards, origin validation, Zod
   boundary schemas, ADR-0008 fail-closed, exact-approval USDC flows, VRF
   callbacks, structured audit logs. Unmitigated cells become gaps.
5. **Fund-adjacent deep dives** (reentrancy, oracle/VRF manipulation,
   griefing, stuck operator nonce): reference `contract-security` and
   `self-security-audit` instead of duplicating their checklists.
6. **CRA Art. 14 reportable-event mapping** (vigente desde 2026-09-11;
   fuente: <https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act-summary-legislative-text>).
   Cada amenaza catalogada debe responder: ¿se reporta? ¿plazo (early
   warning 24h, notification 72h, final ≤14d)? ¿canal (ENISA SRP)?
   ¿evidencia? La columna `Severidad` del gap table usa CVSS 4.0
   (spec v1.2, FIRST —
   <https://www.first.org/cvss/specification-document> y
   <https://www.first.org/cvss/v4.0/user-guide>): grupos Base / Threat /
   Environmental / Supplemental, Attack Requirements (AT) explícitos,
   impacto scoped al sistema vulnerable y subsecuentes (Scope de CVSS
   3.1 eliminado). La skill `compliance-check` mantiene la matriz C5 que
   liga plazos CRA al inventario de brechas.
7. **Write the gap table**: gap, severity (CVSS 4.0 base score + vector),
   owner, target date, CRA reportability (`yes`/`no`, `24h`/`72h`/`14d`/`n/a`),
   evidence source. Feed reportable-event classification into
   `docs/runbooks/` via incident-response.
8. **Date the document** in its header; record reviewer sign-off at the bottom.

## External references

See `references/attacker-models.md` for attack-pattern catalogs and privacy guidance:

- **CAPEC 3.9** (559 patterns, `capec.mitre.org`): cross-reference each STRIDE threat
  with CAPEC patterns per boundary (see `references/attacker-models.md` for examples).
- **EDPB Guidelines 02/2026** (anonimización): apply to the "Identidad SIWE" asset
  and browser↔WS boundary — ensure no raw addresses in logs/analytics outside EEE
  without pseudonimisation.
- **OWASP Threat Modeling**: `owasp.org/projects/threat-modeling-project` (200); the old
  `www-project-threat-model/` URL returns 404.

## Boundaries vs sibling skills

| Concern | Owner |
|---|---|
| Executing Slither/Aderyn/ZAP toolchain | `self-security-audit` |
| Contract-specific vulnerability review | `contract-security` |
| GGA rule compliance while coding | `blockchain-game-security` |
| Deciding *what to model* and writing the document | this skill |
