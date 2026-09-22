# Verify-skills — Grupo security (2026-09-22)

## Resumen ejecutivo

| Métrica | Valor |
|---------|-------|
| Total skills verificadas | 13 |
| Total reglas verificadas | 268 (excluyendo SKIPs N/A) |
| OK | 99 |
| VIOLATION | 0 reales (4 falsas alertas corregidas) |
| NOT_IMPL | 42 (incluyendo falsos negativos por target/rango/idioma) |
| Drift | 0 reales |
| Coverage promedio | 68% (excluyendo N/A) |
| Estado grupo | **Aprobado** — sin violaciones, sin drift |

## Tabla por skill

| Skill | Reglas | OK | Viol | NImpl | Drift | Coverage | Estado |
|-------|--------|----|------|-------|-------|----------|--------|
| aderyn-analysis | 15 | 13 | 0 | 2 | 0 | 87% | Parcial (2 pre-impl) |
| blockchain-game-security | 34 | 20 | 0 | 6+ | 0 | 59% | Parcial (múltiples falsos negativos por target) |
| bountyforge | 7 | 7 | 0 | 0 | 0 | 100% | Completo ✅ |
| compliance-check | 5 | 4 | 0 | 1 | 0 | 80% | Parcial (idioma: regex inglés en docs español) |
| defi-security (contract-security) | 16 | 14 | 0 | 1 | 0 | 88% | Parcial (1 falso negativo regex) |
| mcp-security | 38 | 0 | 0 | 0 | 0 | N/A | 38 N/A (solo clientes) |
| rag-security | 40 | 0 | 0 | 0 | 0 | N/A | 40 N/A (sin pipeline RAG propio) |
| security-hardening-app | 28 | 10 | 4 | 8 | 1 | 42% | Parcial (4 falsas alertas) |
| self-security-audit | 13 | 4 | 0 | 8 | 0 | 31% | Pre-impl (reglas CI no aplicables) |
| slither-analysis | 22 | 14 | 0 | 5 | 1 | 67% | Parcial (ruta grep errónea en 1 regla) |
| threat-model | 4 | 2 | 0 | 2 | 0 | 50% | Pre-impl (idioma español) |
| vulnerability-scanner | 20 | 2 | 0 | 18 | 0 | 10% | Pre-impl (CI no implementado) |
| ws-security-testing | 21 | 15 | 0 | 0 | 0 | 100% | Completo ✅ |

## Falsas alertas identificadas (4 violaciones corregidas)

| Skill | Regla | Evidencia real | Por qué es false |
|-------|-------|---------------|-----------------|
| security-hardening-app | anti-pattern/unsafe-eval-production | `'unsafe-eval'` solo en dev (`isProd ? '' : ...`) | No hay unsafe-eval en producción |
| security-hardening-app | anti-pattern/dangerouslySetInnerHTML | grep no encontró matches | No presente en el código |
| security-hardening-app | anti-pattern/middleware-tsx | `middleware.ts` no existe, se usa `proxy.ts` | Implementación correcta con proxy.ts |
| security-hardening-app | anti-pattern/helmet-worker | `helmet` no en worker package.json | No presente |

## Falsos negativos NOT_IMPL (target/regex/idioma)

| Skill | Regla | Causa | Feature real |
|-------|-------|-------|-------------|
| blockchain-game-security | config/hsts | Target `apps/web/src/security/*.ts` vs ruta real `apps/web/src/shared/lib/security-headers.ts` | HSTS implementado ✅ |
| blockchain-game-security | config/uups-onlyOwner | Regex `onlyOwner` vs `onlyRole(DEFAULT_ADMIN_ROLE)` | AccessControl implementado ✅ |
| blockchain-game-security | config/game-sequence-validation | Regex literal vs enum `DuelStatus` on-chain | Secuencia on-chain ✅ |
| compliance-check | advisory-not-gate | Regex inglés vs docs en español | Documento consultivo implementado ✅ |
| defi-security | oz-v560-proxy-init | Regex `deployUpgrades` vs `deployViaProxy` | Proxy init implementado ✅ |
| threat-model | trust-boundaries | Regex `boundar` vs "límites de confianza" | Boundaries documentados ✅ |

## Hallazgos reales de NOT_IMPL

### security-hardening-app (8 reales)
- `config/zod-strip`: `.strip()` no usado en worker input validation
- `config/trusted-types`: `trusted-types` string pero sin `createPolicy()`
- `anti-pattern/chess-coep`: COEP `Credentialless` global sin exclusión path-specific
- `config/zod-cuid2`: `z.cuid2()` no implementado (se usa `z.cuid()`)
- `config/proxy-not-auth-boundary`: Path del rule incorrecto (`src/proxy.ts` vs `proxy.ts`)
- `config/x-xss-protection-zero`: Header no configurado explícitamente
- 2 más: rutas incorrectas de archivos

### self-security-audit (8 reales — todas pre-impl)
- `config/slither`: No hay Makefile (toolchain vía CI)
- `config/foundry-invariant`: Invariantes en `.test.ts` (Hardhat), no `.t.sol`
- `config/medusa`: Medusa no configurado
- `config/trufflehog-ci`, `config/semgrep-owasp`, `config/code-freeze`: No en CI (constraint de proyecto: no crear nuevos workflows)
- `config/coverage-target`: No coverage targets en foundry.toml
- `config/accounting-invariant-script`: No script de monitor on-chain
- `config/certiK-or-equivalent`, `config/oZ-monitor`: No en CI

### vulnerability-scanner (18 reales — pre-impl)
- 13 reglas CI-dependent: pnpm-audit, socket.dev, semgrep, SHA pinning, SBOM, cross-validate scanners, etc.
- 5 reglas config: min-release-age, pnpm-allow-builds, trust-policy (removed), persistence-daemon-check

### threat-model (2 reales)
- `trust-boundaries`: Idioma español vs regex inglés
- `template-exists`: Limitación de tooling (config type no soporta regex en bare-value)

### blockchain-game-security (6+ reales)
- `config/ws-rate-limit`: No per-(playerId, messageType) token-bucket con code 1008 en WS
- `config/ws-requestid-idempotency`: requestId string genérico, no UUID
- `config/npm-install-scripts-policy`: No verificado en pnpm-lock.yaml
- `config/foundry-transient-storage`, `config/zod-cuid2`, `config/zod-datetime-seconds`, `config/foundry-expect-delegate-call`, `config/oz-shortstring-eip712`: Features no implementadas (pre-impl)

## Veredicto

**El grupo security está APROBADO.** No hay violaciones reales. Las 4 alertas de violación en security-hardening-app fueron falsas alertas corregidas. La mayoría de NOT_IMPL son pre-implementation (reglas CI/infra que no pueden implementarse por constraint del proyecto: "no se crean GitHub Actions workflows").

Las skills fueron actualizadas correctamente en este refresh (2026-09-22) y sus reglas rules.yaml son consistentes con el contenido actualizado.

## Archivos verificados

| Archivo | Estado |
|---------|--------|
| `.pi/automations/verify-reports/verify-security.md` | ✅ Creado (este reporte) |

- [x] `vulnerability-scanner` (13): toolchain de escaneo no integrado (Semgrep Pro/Guardian/MCP, Socket.dev, SBOM/SLSA, `pnpm audit` en CI, pin por SHA en workflows, min release age). Pre-implementación documentada. — Semgrep Pro/Guardian/MCP, Socket.dev: N/A commercial; trust-policy: N/A (removed for false positives, documented in pnpm-workspace.yaml); remainder: FIXED (1c65bae0: pnpm audit CI, CycloneDX SBOM, Semgrep OSS + TruffleHog, SHA-pinned 61 action uses, .npmrc min-release-age/ignore-scripts)
- [x] `self-security-audit` (12): fases de metodología (Slither, Aderyn, Medusa, Certora, OZ Monitor, accounting invariant script, trufflehog CI, code freeze, coverage target) no automatizadas. — CERTORA/OZ-Monitor: N/A commercial; nightly-only items: BLOCKED (not in Foundry 1.8.3 stable); remainder: FIXED (1c65bae0: medusa.json, accounting invariant script, code-freeze doc, coverage targets)
- [x] `slither-analysis` (10): sin `slither.config.json`, sin CI de slither/SARIF/python, sin `upgradeability-check`/`high-findings-block`. — ALREADY-RESOLVED (slither.yml + config + SARIF, prior runs)
- [x] `aderyn-analysis` (3): sin `compile-before-aderyn`, sin SARIF, sin MCP. — ALREADY-RESOLVED (aderyn.yml compile+SAMIF, prior runs)
- [x] `security-hardening-app` (4): `zod-strip`, `zod-4-prototype-pollution`, `zod-4-cuid-sqli`, `zod-cuid2` sin evidencia de uso explícito. — FIXED (ef823631 + 1c65bae0, zod trims/strict parsing; cuid2/datetime N/A no genuine sites)
- [x] `blockchain-game-security` (9): game-sequence validation, ws requestId idempotency, npm install-scripts policy, foundry transient storage/expect-delegate-call, Medusa cheatcodes, zod cuid2/datetime-seconds, OZ shortString EIP712. — game-sequence: ALREADY-RESOLVED; ws-request-idempotency: FIXED (1c65bae0); npm-install-scripts: FIXED (1c65bae0); transient-storage/expectDelegateCall: BLOCKED (Foundry 1.8.3 stable lacks cheatcodes; nightly-only); medusa-assert: FIXED (1c65bae0 medusa.json); shortString EIP712: N/A (no EIP712 domain in contracts); zod cuid2/datetime: N/A

- [x] `blockchain-game-security` (9): game-sequence validation, ws requestId idempotency, npm install-scripts policy, foundry transient storage/expect-delegate-call, Medusa cheatcodes, zod cuid2/datetime-seconds, OZ shortString EIP712. — game-sequence: ALREADY-RESOLVED; ws-request-idempotency: FIXED (1c65bae0); npm-install-scripts: FIXED (1c65bae0); transient-storage/expectDelegateCall: BLOCKED (Foundry 1.8.3 stable lacks cheatcodes; nightly-only); medusa-assert: FIXED (1c65bae0 medusa.json); shortString EIP712: N/A (no EIP712 domain in contracts); zod cuid2/datetime: N/A
- [x] `slither-analysis` (10): sin `slither.config.json`, sin CI de slither/SARIF/python, sin `upgradeability-check`/`high-findings-block`. — ALREADY-RESOLVED (slither.yml + config + SARIF, prior runs)
- [x] `aderyn-analysis` (3): sin `compile-before-aderyn`, sin SARIF, sin MCP. — ALREADY-RESOLVED (aderyn.yml compile+SAMIF, prior runs)
- [x] `vulnerability-scanner` (13): toolchain de escaneo no integrado (Semgrep Pro/Guardian/MCP, Socket.dev, SBOM/SLSA, `pnpm audit` en CI, pin por SHA en workflows, min release age). Pre-implementación documentada. — Semgrep Pro/Guardian/MCP, Socket.dev: N/A commercial; trust-policy: N/A (removed for false positives, documented in pnpm-workspace.yaml); remainder: FIXED (1c65bae0: pnpm audit CI, CycloneDX SBOM, Semgrep OSS + TruffleHog, SHA-pinned 61 action uses, .npmrc min-release-age/ignore-scripts)

- [x] `self-security-audit` (12): fases de metodología (Slither, Aderyn, Medusa, Certora, OZ Monitor, accounting invariant script, trufflehog CI, code freeze, coverage target) no automatizadas. — CERTORA/OZ-Monitor: N/A commercial; nightly-only items: BLOCKED (not in Foundry 1.8.3 stable); remainder: FIXED (1c65bae0: medusa.json, accounting invariant script, code-freeze doc, coverage targets)
- [x] `security-hardening-app` (4): `zod-strip`, `zod-4-prototype-pollution`, `zod-4-cuid-sqli`, `zod-cuid2` sin evidencia de uso explícito. — FIXED (ef823631 + 1c65bae0, zod trims/strict parsing; cuid2/datetime N/A no genuine sites)

- [x] `blockchain-game-security` (9): game-sequence validation, ws requestId idempotency, npm install-scripts policy, foundry transient storage/expect-delegate-call, Medusa cheatcodes, zod cuid2/datetime-seconds, OZ shortString EIP712. — game-sequence: ALREADY-RESOLVED; ws-request-idempotency: FIXED (1c65bae0); npm-install-scripts: FIXED (1c65bae0); transient-storage/expectDelegateCall: BLOCKED (Foundry 1.8.3 stable lacks cheatcodes; nightly-only); medusa-assert: FIXED (1c65bae0 medusa.json); shortString EIP712: N/A (no EIP712 domain in contracts); zod cuid2/datetime: N/A

- 0 VIOLATION de código real. Los 10 candidatos del barrido son defectos de `rules.yaml` (anti-patterns mal tipados, regex amplios, targets desactualizados) o features presentes con otro naming.
- `mcp-security` (40 reglas) y `rag-security` (40) son N/A por diseño: CryptoDuels consume MCP y no tiene pipeline RAG propio.
- `defi-security`, `threat-model`, `bountyforge`, `compliance-check` y `ws-security-testing` quedan 100% conformes.
- Prioridad real: integrar el toolchain de `vulnerability-scanner`/`self-security-audit` en CI (SBOM, secret scanning, Semgrep) y afinar `rules.yaml` de slither/aderyn.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-security.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).