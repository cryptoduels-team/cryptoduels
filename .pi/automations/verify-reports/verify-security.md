# Verify-skills — Grupo security (2026-09-14)

Ejecución: Fase 6 de `update-skills-security.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C, contrastada con el run del 2026-09-08.
Alcance: 13 skills, 260 reglas (171 verificables + 89 `n/a` informativas — excluidas de coverage).

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| aderyn-analysis | 11 | 0 | 3 | 0 | 0 | 79% | Completo |
| blockchain-game-security | 28 | 0 | 9 | 0 | 0 | 76% | Completo |
| bountyforge | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| compliance-check | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| defi-security | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| mcp-security | 0 | 0 | 0 | 0 | 0 | N/A | N/A (40 `n/a`) |
| rag-security | 0 | 0 | 0 | 0 | 0 | N/A | N/A (40 `n/a`) |
| security-hardening-app | 20 | 0 | 4 | 0 | 0 | 83% | Completo |
| self-security-audit | 1 | 0 | 12 | 0 | 0 | 8% | Pre-impl |
| slither-analysis | 11 | 0 | 10 | 0 | 0 | 52% | Parcial |
| threat-model | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| vulnerability-scanner | 6 | 0 | 13 | 0 | 0 | 32% | Parcial |
| ws-security-testing | 13 | 0 | 0 | 0 | 0 | 100% | Completo |

Totales: 120 OK | 0 VIOLATION | 51 NOT_IMPL | 0 DRIFT | 89 INFO. Coverage del grupo: 70% (120/171).

## NOT_IMPL — Gaps reales (agrupados)

- [x] **`vulnerability-scanner` (13)**: toolchain de escaneo no integrado (Semgrep Pro/Guardian/MCP, Socket.dev, SBOM/SLSA, `pnpm audit` en CI, pin por SHA en workflows, min release age). Pre-implementación documentada. — Semgrep Pro/Guardian/MCP, Socket.dev: N/A commercial; trust-policy: N/A (removed for false positives, documented in pnpm-workspace.yaml); remainder: FIXED (1c65bae0: pnpm audit CI, CycloneDX SBOM, Semgrep OSS + TruffleHog, SHA-pinned 61 action uses, .npmrc min-release-age/ignore-scripts)
- [x] **`self-security-audit` (12)**: fases de metodología (Slither, Aderyn, Medusa, Certora, OZ Monitor, accounting invariant script, trufflehog CI, code freeze, coverage target) no automatizadas. — CERTORA/OZ-Monitor: N/A commercial; nightly-only items: BLOCKED (not in Foundry 1.8.3 stable); remainder: FIXED (1c65bae0: medusa.json, accounting invariant script, code-freeze doc, coverage targets)
- [x] **`slither-analysis` (10)**: sin `slither.config.json`, sin CI de slither/SARIF/python, sin `upgradeability-check`/`high-findings-block`. — ALREADY-RESOLVED (slither.yml + config + SARIF, prior runs)
- [x] **`aderyn-analysis` (3)**: sin `compile-before-aderyn`, sin SARIF, sin MCP. — ALREADY-RESOLVED (aderyn.yml compile+SAMIF, prior runs)
- [x] **`security-hardening-app` (4)**: `zod-strip`, `zod-4-prototype-pollution`, `zod-4-cuid-sqli`, `zod-cuid2` sin evidencia de uso explícito. — FIXED (ef823631 + 1c65bae0, zod trims/strict parsing; cuid2/datetime N/A no genuine sites)
- [x] **`blockchain-game-security` (9)**: game-sequence validation, ws requestId idempotency, npm install-scripts policy, foundry transient storage/expect-delegate-call, Medusa cheatcodes, zod cuid2/datetime-seconds, OZ shortString EIP712. — game-sequence: ALREADY-RESOLVED; ws-request-idempotency: FIXED (1c65bae0); npm-install-scripts: FIXED (1c65bae0); transient-storage/expectDelegateCall: BLOCKED (Foundry 1.8.3 stable lacks cheatcodes; nightly-only); medusa-assert: FIXED (1c65bae0 medusa.json); shortString EIP712: N/A (no EIP712 domain in contracts); zod cuid2/datetime: N/A

## Falsos positivos / defectos de regla descartados (Fase C)

- [x] `aderyn-analysis/require-with-string`, `defi-security/custom-errors` — **0** `require("...")` en `contracts/contracts/*.sol`; regex falso positivo (compartido con blockchain).
- [x] `aderyn-analysis/state-change-without-event` — regex captura lecturas y escrituras (`CryptoDuelsVault.sol:129` es un write con evento).
- [x] `slither-analysis` (6 VIOLATION: unprotected-upgrade, unindexed-event-address, costly-loop, cei-vrf-callback, custom-storage-layout, msg-value-in-nonpayable) — todos falsos positivos verificados: `_authorizeUpgrade` con `onlyRole`, `__gap` estándar UUPS, CEI correcto, `msg.value` en funciones `payable`.
- [x] `blockchain-game-security/anti-pattern/ws-origin-validation` y `block-timestamp-randomness` — la validación de Origin existe y la aleatoriedad usa VRF (no `block.timestamp`).
- [x] `blockchain-game-security/config/csp-nonce-per-request`, `hsts`, `uups-onlyOwner`, `env-validation-zod` y `nextjs-version` — features implementadas en paths/formatos distintos al target.
- [x] `security-hardening-app/config/csp-nonce-randombytes` (CSP nonce existe) y 6 reglas `RULE-TARGET` (csp-strict-dynamic, security-headers, x-xss-protection, env-validation, proxy, trusted-types) — implementadas en `apps/web` con otro path.
- [x] `ws-security-testing/origin-validation`, `siwe-nonce-server-generated`, `custom-close-codes-range` — implementados como `allowedOrigins` (`ws/server.ts`), `nonceManager.generate()` y `close-codes.ts` (4001–4009).

## Notas

- **0 VIOLATION de código real.** Los 10 candidatos del barrido son defectos de `rules.yaml` (anti-patterns mal tipados, regex amplios, targets desactualizados) o features presentes con otro naming.
- `mcp-security` (40 reglas) y `rag-security` (40) son N/A por diseño: CryptoDuels consume MCP y no tiene pipeline RAG propio.
- `defi-security`, `threat-model`, `bountyforge`, `compliance-check` y `ws-security-testing` quedan 100% conformes.
- Prioridad real: integrar el toolchain de `vulnerability-scanner`/`self-security-audit` en CI (SBOM, secret scanning, Semgrep) y afinar `rules.yaml` de slither/aderyn.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-security.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).
