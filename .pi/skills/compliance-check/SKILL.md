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
  updated: "2026-08-30"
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
  digital elements" placed on the EU market.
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
   human with an ADR via write-adr.
5. CRA vulnerability handling: cross-check that the disclosure contact in
   `docs/product/SECURITY.md` is current and that SBOM practice (docs/templates/sbom.md)
   has an owner; reportable-event timing links to incident-response runbooks.
6. Append the review date and reviewer to the verdict table; list open gaps
   with owners.

## Boundaries vs sibling skills

| Concern | Owner |
|---|---|
| Threat enumeration (STRIDE) | `threat-model` |
| Implementing a technical control | ordinary dev work + `blockchain-game-security` |
| Security auditing code | `self-security-audit` |
| Mapping controls to RGPD/CRA articles in a document | this skill |
