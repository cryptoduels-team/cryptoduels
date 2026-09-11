# Verify-skills — Grupo security (2026-09-08)
**Fecha:** 2026-09-08
**Run:** deep refresh (update-skills --deep --group security)

## Tabla Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| defi-security | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| blockchain-game-security | 24 | 0 | 10 | 0 | 0 | 71% | Parcial |
| security-hardening-app | 20 | 0 | 3 | 0 | 0 | 87% | Completo |
| vulnerability-scanner | 2 | 0 | 17 | 0 | 0 | 11% | Pre-impl |
| self-security-audit | 1 | 0 | 12 | 0 | 0 | 8% | Pre-impl |
| slither-analysis | 8 | 4† | 9 | 0 | 0 | 38% | Parcial |
| aderyn-analysis | 9 | 1† | 3 | 0 | 0 | 69% | Parcial |
| mcp-security | — | 0 | 34 (n/a) | 0 | 0 | N/A | N/A (cliente MCP, no servidor) |
| rag-security | — | 0 | 40 (n/a) | 0 | 0 | N/A | N/A (sin pipeline RAG propio) |
| ws-security-testing | 12 | 0 | 6 (n/a) | 0 | 0 | 100% | Completo |

† Violaciones = defectos de `rules.yaml` (tipo de regla incorrecto), NO del código. Detalle abajo.

**Total:** 0 VIOLATION de código real · 5 defectos de clasificación en rules.yaml (slither/aderyn) · 0 CRITICAL.

## Incidencias del verificador

- [x] Verificador 1 (porción defi-security..self-security-audit): intento 1 devolvió reporte truncado; intento 2 devolvió vacío. Se usa la tabla resumen del intento 1 (completa); los listados detallados de NOT_IMPL de esa porción quedan sin volcado por fallo del sub-agente (no bloquea).
- [x] Verificador 2 (porción slither-analysis..ws-security-testing): intento 1 vacío; intento 2 completado con reporte íntegro.

## Detalle por Skill

### defi-security (18 reglas, 100% coverage — Completo)

- [x] access-control-public — `onlyRole`/`AccessControl` en CryptoDuelsVault.sol:7,31,175-490
- [x] cei-pattern — `nonReentrant` en CryptoDuelsVault.sol (14 refs)
- [x] safe-erc20 — SafeERC20 en Vault:8,34
- [x] invariant-check — fórmula accounting en Vault:21
- [x] inDuel-guard — `inDuel` en Vault (17 refs)
- [x] vrf-callback-active-check — `duel.status != DuelStatus.ACTIVE` en Vault:224,241,290,322,347
- [x] withdraw-not-pausable — `whenNotPaused` NO en withdraw()/cancelDuel()
- [x] custom-errors — 0 `require("string")`
- [x] emit-events — Deposited (L210), Withdrawn (L219), DuelResolved (L311)
- [x] disable-initializers — Vault:150
- [x] vrf-idempotency — `vrfRequestToDuelId` en Vault:70,278,288,293,309
- [x] natspec — 100+ ubicaciones
- [x] no-delegatecall — 0 matches
- [x] no-tx-origin — 0 matches
- [x] fee-bounds — `MAX_FEE_BPS = 1000` en Vault:40, check en L366
- [x] oz-v570-proxy-storage-slot — StorageLayoutUpgradeable NO encontrado
- [x] oz-v560-proxy-init — deployViaProxy + initialize en deploy/002_deploy_vault.ts:73-99
- [x] oz-v570-eip712-shortstring / oz-v570-no-at-method — n/a (no aplican)

### blockchain-game-security (33 reglas, 71% — Parcial)

- [x] 24 reglas OK (csp-nonce-per-request, unsafe-eval-production, unsafe-inline, meta-csp-tag, hsts, x-content-type... evidencia en csp-config.ts:31,38,40 y security-headers.ts:14,42)
- [ ] NOT_IMPL: 10 reglas sin implementar (superficies previstas, no regressions) — detalle no volcado por truncamiento del verificador 1; revisar en próximo run
- [x] 0 VIOLATION

### security-hardening-app (23 reglas, 87% — Completo)

- [x] 20 reglas OK
- [ ] NOT_IMPL: 3 reglas (detalle truncado por fallo del verificador 1)
- [x] 0 VIOLATION

### vulnerability-scanner (20 reglas, 11% — Pre-impl por diseño)

- [x] 2 reglas OK; 17 NOT_IMPL: la skill documenta toolchain objetivo (Semgrep Pro, Socket, SBOM/SLSA) aún no integrado en CI del repo. Pre-implementación documentada, no defecto.

### self-security-audit (13 reglas, 8% — Pre-impl por diseño)

- [x] 1 regla OK; 12 NOT_IMPL: fases del methodology (Certora, Medusa, ZAP) no automatizadas aún. Pre-implementación documentada, no defecto.

### slither-analysis (21 reglas, 38% — Parcial)

- [ ] NOT_IMPL: `slither-config` (no existe contracts/slither.config.json), `exclude-dependencies` (hardhat.config.ts sin config slither), `hatchling-build` (sin requirements.txt/pyproject), `warn-unused-ignores` (sin .slither-hint), `upgradeability-check`/`high-findings-block`/`sarif-export`/`python-version`/`reentrancy-detector` (CI-dependent, .github/workflows ausente — pre-impl por diseño)
- [ ] VIOLATION rules.yaml (falso positivo, corregir tipo de regla): `unprotected-upgrade` en CryptoDuelsVault.sol:490 — `_authorizeUpgrade` CON `onlyRole` es la protección, no la vulnerabilidad (anti-pattern → pattern)
- [ ] VIOLATION rules.yaml: `cei-vrf-callback` en Vault:287 — `_fulfillRandomSeed` es CEI correcto (anti-pattern → pattern)
- [ ] VIOLATION rules.yaml: `custom-storage-layout` en Vault:94 — `__gap` es estándar UUPS (anti-pattern → pattern)
- [ ] VIOLATION rules.yaml: `msg-value-in-nonpayable` en Vault:277,493 — regex falso positivo, `msg.value` está en funciones `payable` (createDuel, receive)

### aderyn-analysis (13 reglas, 69% — Parcial)

- [ ] NOT_IMPL: `compile-before-aderyn`, `highs-only-quick-check`, `sarif-output` — CI-dependent (pre-impl por diseño)
- [ ] VIOLATION rules.yaml: `state-change-without-event` — regex `balances[|duel[|inDuel[` captura lecturas, no solo escrituras sin evento; acotar regex (warn)

### mcp-security (34 reglas — N/A por diseño)

- [x] Todas `type: n/a`: CryptoDuels consume MCP (clientes), no implementa servidores con Tasks. 0 violaciones.

### rag-security (40 reglas — N/A por diseño)

- [x] Todas `type: n/a`: no hay pipeline RAG propio. 0 violaciones.

### ws-security-testing (18 reglas, 100% de las aplicables — Completo)

- [x] 12 reglas OK; 6 `n/a` (infra de fuzzing/multi-instance no implementada). 0 violaciones.

## Pendientes (accionables)

- [ ] Corregir 4 reglas `anti-pattern` → `pattern` en slither-analysis/rules.yaml (falsos positivos verificados contra código)
- [ ] Acotar regex de `state-change-without-event` en aderyn-analysis/rules.yaml
- [ ] Re-ejecutar verificación detallada de blockchain-game-security (10 NOT_IMPL) y security-hardening-app (3 NOT_IMPL) — detalle perdido por fallo del verificador 1
