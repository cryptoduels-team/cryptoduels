# Verify-skills — Grupo security (2026-10-06)

Ejecución: verify-skills --no-agents --group security, dividido en 3 sub-agentes read-only (gentle-ai-verify). Fecha del run: 2026-10-06. Este reporte se sobrescribe completamente en cada run (no hay retención histórica — cada ejecución produce un reporte nuevo que reemplaza al anterior). Los sub-agentes son read-only; la generación de este reporte escrito es la única operación de escritura.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | N/A | Coverage | Estado |
|-------|----|------|-------|-------|-----|-----|----------|--------|
| aderyn-analysis | 6 | 0 | 3 | 0 | 1 | 0 | 60% | Parcial |
| blockchain-game-security | 22 | 1 | 6 | 0 | 1 | 0 | 73% | Violation (preexistente) |
| bountyforge | 7 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| compliance-check | 5 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| defi-security | 16 | 0 | 1 | 0 | 0 | 2 | 100% | Completo |
| mcp-security | 0 | 0 | 0 | 0 | 0 | 42 | — | N/A (cliente MCP, no servidor) |
| rag-security | 0 | 0 | 0 | 0 | 0 | 43 | — | N/A (sin pipeline RAG) |
| security-hardening-app | 13 | 0 | 2 | 0 | 0 | 6 | 100% | Completo |
| self-security-audit | 5 | 0 | 4 | 0 | 0 | 0 | 56% | Parcial |
| slither-analysis | 9 | 0 | 4 | 0 | 0 | 0 | 69% | Parcial |
| threat-model | 4 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| vulnerability-scanner | 8 | 0 | 5 | 1 | 0 | 0 | 62% | Parcial |
| ws-security-testing | 9 | 0 | 0 | 0 | 0 | 5 | 100% | Completo |

## VIOLATION (1)

- [ ] blockchain-game-security/csp-nonce-cache-poisoning (severity: error) — `apps/web/proxy.ts:78`: nonce de `buildCsp()` → `btoa(...)` → header `x-nonce` → layout → script nonce, sin sanitización del nonce. Reportado por verificador 1; hallazgo preexistente del código (no introducido por este PR). Revisar y confirmar contra el código antes de fijar.

## NOT_IMPL verificados (sin falsos positivos)

### blockchain-game-security (6)
- [ ] `game-sequence-validation`: secuencia WAITING/MATCHED/ACTIVE/RESOLVED no explícita en worker
- [ ] `ws-requestid-idempotency`: worker usa ULID (`packages/shared/src/schemas/ws-messages.ts:37`), la regla espera UUID
- [ ] `env-validation-zod`: `env-schema.ts` vive en `packages/shared/src/`, la regla targetea `apps/worker/src/`
- [ ] `zod-compile-ws`: `z.compile()` solo presente en node_modules
- [ ] `transient_storage`: sin uso en contracts/test/
- [ ] `expectDelegateCall`: sin uso en contracts/test/

### security-hardening-app (4, 2 falsos positivos descartados)
- [ ] `trustedTypes`: no implementado (sin `createPolicy` en security-headers.ts/csp.ts)
- [ ] `config/zod-strip`: sin `.strip()` en producción (validación implícita Zod 4.6)
- [x] FALSO POSITIVO descartado: `anti-pattern/chess-coep` (no existe ruta /chess; regla obsoleta)
- [x] FALSO POSITIVO descartado: `config/ws-ip-cap` (`connectionsByIp` y `maxConnectionsPerIp` existen en `apps/worker/src/ws/server.ts:30,106-125`)

### defi-security (1)
- [ ] `oz-v560-proxy-init`: sin `deployUpgrades` en scripts de deploy (se usa hardhat-deploy con `proxy: { kind: 'UUPS' }`)

### aderyn-analysis (3)
- [ ] `highs-only` (CI-only, por diseño), `state-variable-could-be-constant`, `state-variable-could-be-immutable` (sin state vars constantes/immutable en contracts de producción)

### self-security-audit (4)
- [ ] `foundry-invariant`: invariant tests existen (`AccountingInvariant.t.sol`, `FeeExactness.t.sol`) pero sin `lock-build` en foundry.toml/CI
- [ ] `medusa`: Medusa no instalado como dependencia
- [ ] `semgrep` completo y `certik` en CI: workflows existen (`security-audit.yml` con TruffleHog) sin cobertura completa

### slither-analysis (4)
- [ ] `upgradeability-check`: sin `slither-check-upgradeability` en `.github/workflows/slither.yml`
- [ ] `sarif-export`: N/A (Slither 0.11.6 emite JSON, no SARIF)
- [ ] `python-version`: N/A (script corre nativo, sin setup-python)
- [ ] `reentrancy-detector`: detectores corren por defecto, sin flags explícitos

### vulnerability-scanner (5, decisiones deliberadas documentadas en security-audit.yml:6)
- [ ] `socket-dev`, `semgrep-pro`, `semgrep-guardian`, `semgrep-mcp`, `cross-validate-two-scanners`: herramientas comerciales reemplazadas deliberadamente por open-source

## Drift (1)

- [ ] vulnerability-scanner/trust-policy: regla espera `trust-policy` en `.npmrc`; removida deliberadamente con controles alternativos documentados (`pnpm-workspace.yaml:148`, `minimumReleaseAge: 1440`, `blockExoticSubdeps`)

## Verificaciones OK destacadas (evidencia)

- [x] ws-security-testing 100%: origin-validator (`apps/worker/src/auth/origin-validator.ts:37,78`), maxPayload 4KB (`server.ts:42`), perMessageDeflate off (`server.ts:43`), token bucket (`rate-limiter.ts:11,68,100`), SIWE nonce timing-safe (`safe-compare.ts:24,32`), close codes 4000-4999 (`close-codes.ts:18-29`), heartbeat 30s (`heartbeat.ts:14`)
- [x] slither-analysis: `--fail-high` en script (security-slither-wsl.sh:57), `_authorizeUpgrade` con `DEFAULT_ADMIN_ROLE` (`CryptoDuelsVault.sol:200`), `initialize()` + `reinitializer(1)` (`CryptoDuelsVaultSkill.sol:62-72`)
- [x] vulnerability-scanner: `pnpm audit --prod` en CI (`security-audit.yml:104-107`), SBOM con cdxgen (`security-audit.yml:113-119`), lockfile committed
- [x] threat-model 100%: STRIDE en `docs/security/threat-model.md:3,20`, template en `docs/templates/threat-model.md`, advisory-only (`SKILL.md:37`)
- [x] bountyforge y compliance-check 100% coverage (references completas, `docs/compliance.md` RGPD+CRA+NIS2-excluido)

## Notas de ejecución

- `node .pi/skills/skill-sync/assets/sync.mjs --check`: AGENTS.md in sync (126/127 skills procesadas, 1 auto_invoke=false).
- `pnpm run validate:skills`: 1 fallo PREEXISTENTE fuera del grupo security — `next-upgrade/config-typegen` targetea `apps/web/next-env.d.ts` (archivo gitignored, generado). Falla igual en HEAD antes de este run.
- Verify-skills es read-only: los sub-agentes no modificaron código ni skills durante esta fase.
