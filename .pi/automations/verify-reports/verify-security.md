# Verify-skills — Grupo security (2026-10-13)

Run: update-skills-security automatización (deep refresh 2026-10-13, PR #1478).
Método: 3 sub-agentes verify-skills inline (`--no-agents`), read-only, evidencia path:line.

## Tabla consolidada (13 skills)

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| aderyn-analysis | 13 | 0 | 1 | 0 | 1 | 93% | Parcial |
| blockchain-game-security | 26 | 1 | 9 | 1 | 3 | 66% | Violation (ver nota) |
| bountyforge | 7 | 0 | 0 | 0 | 0 | 100% | Completo |
| compliance-check | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| defi-security | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| mcp-security | 0 | 0 | 0 | 0 | 0 | N/A | N/A (44 reglas n/a por diseño) |
| rag-security | 0 | 0 | 0 | 0 | 0 | N/A | N/A (40 n/a + 3 note) |
| security-hardening-app | 15 | 0 | 2 | 0 | 0 | 88% | OK |
| self-security-audit | 9 | 0 | 7 | 0 | 0 | 69% | Parcial (gaps reconocidos) |
| slither-analysis | 9 | 0 | 11 | 0 | 0 | 45% | Parcial (mayoría falsos positivos de regex) |
| threat-model | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| vulnerability-scanner | 7 | 0 | 9 | 0 | 0 | 44% | Parcial |
| ws-security-testing | 13 | 0 | 0 | 0 | 0 | 76% | Completo (4 reglas N/A pre-impl) |

## VIOLATION / DRIFT

- [ ] blockchain-game-security `uups-onlyOwner` (severidad: error, DRIFT) — `contracts/contracts/CryptoDuelsVault.sol:310` usa `_authorizeUpgrade(...) onlyRole(DEFAULT_ADMIN_ROLE)`; la regla espera el literal `onlyOwner`. **Lectura del verificador**: `onlyRole(DEFAULT_ADMIN_ROLE)` es la práctica OZ v5 intencional del repo (rol root, multi-owner); el regex del `rules.yaml` es el candidato a corregir, no el contrato. Requiere decisión de mantenimiento, no hotfix.

## NOT_IMPL verificados (descartados falsos positivos marcados FP)

### aderyn-analysis
- [ ] `mcp-server-available` — Aderyn MCP no configurado en CI (informativo: el skill lo documenta como opcional).

### blockchain-game-security
- [ ] `block-timestamp-randomness` — **FP probable**: `block.timestamp/number` usados solo como timers; nunca como fuente de aleatoriedad (VRF es la única). Regex demasiado amplio.
- [ ] `game-sequence-validation` — estados existen individualmente; cadena literal no verificable por grep.
- [ ] `ws-requestid-idempotency` — sin requestId UUID visible en `apps/worker/src/**` (correlationId existe via protocolo WS).
- [ ] `npm-install-scripts-policy` — no verificable por grep en lockfile pnpm (política real: `allowBuilds` + `blockExoticSubdeps` en pnpm-workspace.yaml, verificado OK en vulnerability-scanner).
- [ ] `foundry-transient-storage` — cheatcode no usado aún en `VRFTransientReentry.t.sol` (solo menciones).
- [ ] `zod-cuid2` / `zod-datetime-seconds` — **FP benigno**: el proyecto usa ULID (`packages/shared/src/lib/ulid.ts`), no CUID; `z.iso.datetime()` no se usa. Las reglas documentan riscos de librería que no aplican a este repo.
- [ ] `foundry-expect-delegate-call` — cheatcode nuevo no usado aún en foundry tests.
- [ ] `oz-shortstring-eip712` — CryptoDuelsVault no usa EIP712 (regla N/A conceptual).

### slither-analysis (11 NOT_IMPL; patrón general: funcionalidad existe pero el regex de rules.yaml no coincide)
- [ ] `high-findings-block` — **FP**: `scripts/security-slither-wsl.sh:63` usa `--fail-high`; regex busca `fail-on.*high`. Corregir regex.
- [ ] `github-actions-sha-pin`-análogo y otros patrones de CLI: verificar redacción de reglas.
- [ ] `exclude-dependencies` — se pasa por CLI del script, no por hardhat.config (diseño).
- [ ] `upgradeability-check` — el workflow lo declara explícitamente fuera de alcance (`slither.yml:10-11`); la regla pide algo que el repo decidió no automatizar ahí.
- [ ] `sarif-export` — CI sube JSON, no SARIF (decisión documentada en rules.yaml como N/A parcial).
- [ ] `python-version` — venv nativo en vez de setup-python (funcional; regla preferiría action).
- [ ] `reentrancy-detector` / `reentrancy-balance` / `costly-loop` / `unindexed-event-address` / `msg-value-in-nonpayable` — **FP**: sin coincidencias porque el código es correcto (CEI, events indexed, payable correcto); los detectores default de Slither sí corren vía script.
- [ ] `warn-unused-ignores` — sin flag en CI; 0 supresiones inline existentes, riesgo bajo.
- [ ] `unprotected-upgrade-delegatecall` — `onlyDelegateCall` no usado; se usa `onlyRole` (diseño, ver DRIFT arriba).

### vulnerability-scanner (9)
- [ ] `socket-dev` — no integrado en CI.
- [ ] `semgrep-pro` / `semgrep-guardian` / `semgrep-mcp` — versión Pro/Guardian/MCP no contratados; Semgrep OSS sí corre.
- [ ] `cross-validate-two-scanners` — sin trivy/grype/osv (solo TruffleHog de secrets + pnpm audit + cdxgen).
- [ ] `node-ipc-detection` — script ad-hoc no implementado (riesgo histórico bajo con `allowBuilds` + `minimumReleaseAge`).
- [ ] `github-checkout-pr-prevention` — sin `pull_request_target` en absoluto (la mitigación es la ausencia; regla obsoleta para este repo).
- [ ] `github-actions-sha-pin` — **FP**: workflows sí pitean SHA completo (`@3d3c42e5…`); la regex espera `@v…`+mención SHA. Corregir regex.

### security-hardening-app (2)
- [ ] `zod-strip` — default de Zod 4 ya es strip; regla pide explícito.
- [ ] `zod-cuid2` — proyecto usa ULID (FP benigno).

### self-security-audit (7)
- [ ] `medusa` — fuzzing paralelo Medusa no implementado (herramienta roadmap).
- [ ] `semgrep-owasp` — solo mencionado en comentarios del workflow, no ejecutado como regla OWASP específica.
- [ ] `gnosis-safe-owner` — owner del Vault en Saigon aún no es Safe multisig (test de inicialización existe; migración pendiente de operación mainnet).
- [ ] `oZ-monitor` — OpenZeppelin Monitor no configurado.
- [ ] `accounting-invariant-script` — invariantes corren como tests, no como script on-chain periódico.
- [ ] `code-freeze` — política de freeze 7 días no automatizada en CI.
- [ ] `certiK-or-equivalent` — no contratado (la estrategia del repo es self-audit, coherente con skill).

## Notas de calidad de la verificación
- Cero violaciones duras de seguridad: todos los gates críticos verificados presentes (CSP nonce+strict-dynamic, HSTS, origin validator WS, maxPayload 4KB, perMessageDeflate off, token bucket, heartbeat 30s, close codes 4000+, env validation con exit, volume caps, TruffleHog, SBOM cdxgen, allowBuilds, minimumReleaseAge 1440, blockExoticSubdeps, `_disableInitializers`, SafeERC20, nonReentrant, inDuel guard, VRF idempotency, 4 invariantes Foundry).
- Patrón dominante de NOT_IMPL: reglas con regex que no coincide con implementaciones existentes → mantenimiento de `references/rules.yaml` (varios con marca FP).
- `defi-security/rules.yaml` declara `Skill: contract-security` en frontmatter (mismo directorio, consistencia de nombres a revisar en otra ronda).

## Acción sugerida (no bloquea el PR)
- [ ] Corregir regex de rules.yaml en slither-analysis y vulnerability-scanner (5 FP documentados arriba).
- [ ] Decidir mantenimiento: blockchain-game-security `uups-onlyOwner` → aceptar `onlyRole(DEFAULT_ADMIN_ROLE)` como forma canónica.
- [ ] Registrar gaps de herramientas roadmap (Medusa, OZ Monitor, Safe owner, Semgrep rules OWASP) como issues separados si se desean tracked.
