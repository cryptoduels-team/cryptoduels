---
name: compliance-check
description: >-
  Produce and maintain the CryptoDuels compliance matrix in docs/compliance.md
  covering RGPD and the EU Cyber Resilience Act only, using
  docs/templates/compliance.md, linking each control to real repo evidence
  (SECURITY.md, hooks-bridge, CI workflows, runbooks). Scope: RGPD+CRA
  documents only — NIS2 is explicitly excluded (a P2P dApp gaming platform is
  not a NIS2 essential/important entity) and this skill does not implement
  controls or audits code. Advisory only — produces documents, never blocks
  or gates any pipeline or review.
trigger: "cuando revises cumplimiento RGPD o CRA o actualices docs/compliance.md"
auto_invoke:
  - "check RGPD and CRA compliance status"
  - "update the compliance control matrix"
allowed-tools: Read Write Edit Glob Grep
scope: shared
metadata:
  filePattern:
    - "docs/compliance.md"
    - "docs/templates/compliance.md"
  updated: "2026-11-17"
  last_verified: "2026-11-17"
---

<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->

# Compliance Check — RGPD + CRA matrix

Maintain `docs/compliance.md` from `docs/templates/compliance.md`. Every row
must cite an artifact that exists in this repo or names a real gap.

## Non-gating contract

- The deliverable is the matrix plus a gap list; a failing row is a document,
  not a gate.
- MUST NOT block CI, merges, releases, or reviews, and MUST NOT emit
  deny/fail verdicts. Only human-owned gates (PRE-MAINNET-CHECKLIST,
  external audit) can block.

## Scope decisions (closed — do not re-open inline)

- **RGPD: in.** Wallet addresses + session data are personal data when
  linkable to a natural person.
- **CRA: in.** The web app, worker, and smart contracts are "products with
  digital elements" placed on the EU market. Timeline: entry into force 10 dic 2024
  — Chapter IV (notified bodies) 11 jun 2026 — Art. 14 vulnerability-reporting
  obligations ACTIVE since 11 sep 2026 (now) — full application 11 dic 2027. Open-source
  stewards (Art. 24(3)) subject to reporting from 11 dic 2027.

  Art. 14 deadlines (ACTIVE since 11 sep 2026): 24 h early warning to ENISA +
  national CSIRT → 72 h primary notification → 14 d after mitigation availability
  for final vulnerability report → 1 month after the 72 h notification for final
  incident report. Channel: ENISA Single Reporting Platform (SRP). Max sanction:
  15 M EUR or 2.5 % of worldwide turnover; micro-enterprises exempt from the 24 h
  penalty.

  Primary source: https://digital-strategy.ec.europa.eu/en/policies/cyber-resilience-act-summary-legislative-text
  Interpretation guide (27 jul 2026): https://digital-strategy.ec.europa.eu/en/news/commission-publishes-new-guidance-support-businesses-implementation-cyber-resilience-act
- **NIS2: out.** Gaming is not an Annex high-criticality sector; re-assess
  only if the business moves into payments infrastructure or identity
  brokerage (then: new ADR, one extra table).

## Procedure

1. Read the current `docs/compliance.md` (create from template if absent).
2. For each control row, verify the cited evidence file still exists and
   still claims what the row says (`docs/product/SECURITY.md`,
   el wiring de plugins/hooks del runtime, `.github/workflows/`,
   `docs/runbooks/`, ADR-0008).
3. Data flows: document at least the SIWE login flow (address + signature →
   JWT session in Redis with TTL; purpose: authentication; basis: contract
   performance; no third-party transfer except RPC provider). Add one flow per
   new processing activity.
4. On-chain immutability vs RGPD erasure: state the standing position (public
   addresses, lawful basis contract performance, off-chain deletion by
   address) — do not invent new legal theory silently; escalate changes to a
   human with an ADR via write-adr. Where pseudonimización is used on-chain,
   EDPB Guidelines 02/2026 on Anonimización provide technical methods
   (k-anonymity, differential privacy, hashing with salt) — cite as
   reference, not as a new compliance obligation.
   Source: https://www.edpb.europa.eu/our-work-tools/general-guidance/
   guidelines-recommendations-best-practices_en
5. CRA vulnerability handling: cross-check that the disclosure contact in
   `docs/product/SECURITY.md` is current and that SBOM practice (docs/templates/sbom.md)
   has an owner; reportable-event timing links to incident-response runbooks.
   CRA Art. 14 is ACTIVE since 2026-09-11: 24 h early warning to ENISA + national
   CSIRT → 72 h primary notification → 14 d after mitigation for final vulnerability
   report → 1 month after 72 h for final incident report. Channel: ENISA SRP.
   Max sanction: 15 M EUR or 2.5 % of worldwide turnover (micro-enterprises exempt
   from the 24 h penalty). Ensure `docs/compliance.md` C5 reflects the complete
   deadline chain and SRP channel, not just "ENISA" generically.
6. Append the review date and reviewer to the verdict table; list open gaps
   with owners.

## Boundaries vs sibling skills

| Concern | Owner |
|---|---|
| Threat enumeration (STRIDE) | `threat-model` |
| Implementing a technical control | ordinary dev work + `blockchain-game-security` |
| Security auditing code | `self-security-audit` |
| Mapping controls to RGPD/CRA articles in a document | this skill |
