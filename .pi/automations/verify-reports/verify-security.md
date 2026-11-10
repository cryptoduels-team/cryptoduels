# Verify-skills — Grupo security (2026-11-10)

Verificación del contenido real de las 13 skills del grupo `security` contra el código
del monorepo, ejecutada tras el refresh profundo de esta fecha. Tres porciones en
paralelo (13 skills → 3 sub-agentes), modo inline (`--no-agents`), read-only: no se
editó código ni skills durante la verificación.

Clasificación: **OK** implementado y alineado · **Viol** el código contradice la regla ·
**NImpl** la regla no está implementada · **Drift** el contenido describe algo distinto a
lo vigente · **N/A** la regla no aplica por decisión documentada del proyecto.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | N/A | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| aderyn-analysis | 13 | 0 | 1 | 0 | 0 | 93% | Parcial |
| blockchain-game-security | 23 | 1 | 2 | 0 | 0 | 92% | Atención |
| bountyforge | 7 | 0 | 0 | 0 | 0 | 100% | Completo |
| compliance-check | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| defi-security | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| mcp-security | 0 | 0 | 0 | 0 | 52 | 100% | Completo (todo N/A por diseño) |
| rag-security | 0 | 0 | 0 | 0 | 41 | 100% | Completo (todo N/A por diseño) |
| security-hardening-app | 19 | 0 | 1 | 2 | 1 | 82% | Drift |
| self-security-audit | 6 | 0 | 3 | 1 | 2 | 67% | NImpl |
| slither-analysis | 16 | 0 | 1 | 0 | 1 | 94% | Parcial |
| threat-model | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| vulnerability-scanner | 9 | 0 | 4 | 0 | 1 | 64% | Parcial |
| ws-security-testing | 16 | 0 | 3 | 0 | 3 | 80% | Parcial |

Totales: 1 violación (severidad error), 16 NOT_IMPL, 3 Drift, 1 falso positivo descartado.

## VIOLATION (1, severidad error)

- [ ] `blockchain-game-security/config/nextjs-version` — `apps/web/package.json:51` fija
      `next@16.4.3`, por debajo del mínimo `16.4.5` que exige la propia skill. Queda alcanzado
      por los advisories de noviembre 2026 (GHSA-pc58-hwjq-p385, GHSA-rhh4-g77r-r9qj,
      GHSA-vvgp-ww4w-46vf, GHSA-7qx7-33qx-rqx2, GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8,
      GHSA-f3mh-rxg3-f5g2). Aplicabilidad juzgada contra `apps/web`:
      las cuatro de `use cache`/Cache Components y la de self-hosted **no aplican**
      (cero uso de `use cache`, deploy en Vercel); la de SVG es **LOW** (se usa `next/og`,
      no `next/image`); la de Edge `x-middleware-set-cookie` es la única con impacto real,
      y `apps/web/proxy.ts` declara explícitamente que la lógica de auth no vive ahí.
      **Decisión pendiente del director**: bump de dependencia. Fuera del alcance de esta
      automatización, que solo escribe bajo `.pi/skills/`.

## NOT_IMPL con evidencia

- [ ] `aderyn-analysis/mcp-server-available` — `grep "aderyn mcp" .github/workflows/aderyn.yml`
      sin resultados; el workflow solo ejecuta `--highs-only` y `--output`. El MCP server de
      Aderyn es opcional para triage asistido, no parte del gate actual.
- [ ] `blockchain-game-security/config/game-sequence-validation` — la regla espera
      `WAITING.*MATCHED.*ACTIVE.*RESOLVED`; el código usa `PENDING → ACTIVE → RESOLVED |
      CANCELLED | EXPIRED` en `apps/worker/src/duels/domain/duel-state-machine.ts:74-123`.
      Funcionalmente equivalente; la regla debe retargetearse a los nombres reales.
- [ ] `security-hardening-app/config/zod-cuid2` — sin `z.cuid2()` en `packages/shared/src`:
      el proyecto usa ULID (`packages/shared/src/lib/ulid.ts`).
- [ ] `security-hardening-app/config/zod-strip` — sin instancias de `.strip()` en
      `apps/worker/src`: en Zod 4 el stripping es el comportamiento por defecto del object
      parsing, así que el patrón no es observable como texto.
- [ ] `self-security-audit/config/semgrep-owasp` — Semgrep aparece solo en comentarios de
      `.github/workflows/security-audit.yml` (líneas 5 y 11), nunca como paso ejecutable.
- [ ] `self-security-audit/config/oZ-monitor` — OZ Monitor no está configurado; el workflow
      declara que sustituye herramientas comerciales por equivalentes OSS.
- [ ] `self-security-audit/config/code-freeze` — sin gate de code freeze en workflows.
- [ ] `self-security-audit/config/certiK-or-equivalent` — sin CertiK ni equivalente en CI.
- [ ] `self-security-audit/config/gnosis-safe-owner` — `contracts/scripts/safe/upgrade-vault-via-safe.ts:15`
      lee `SAFE_ADDRESS` del entorno; no hay evidencia de `owner` configurado como Safe en
      el contrato ni en CI.
- [ ] `slither-analysis/upgradeability-check` — `slither-check-upgradeability` no se invoca
      en `scripts/security-slither-wsl.sh` ni en `slither.yml`, que lo declara como gap
      intencional ("Upgrade safety is NOT covered here").
- [ ] `vulnerability-scanner/config/semgrep-pro` — sin `semgrep --pro` ni `--supply-chain`
      en `.github/workflows/`.
- [ ] `vulnerability-scanner/config/semgrep-guardian` — sin `guardian` ni reglas AI Security.
- [ ] `vulnerability-scanner/config/semgrep-mcp` — `.vscode/` no existe en el repo.
- [ ] `vulnerability-scanner/config/cross-validate-two-scanners` — sin `trivy`, `grype` ni
      `osv` en CI; solo TruffleHog para secretos, no para dependencias.
- [ ] `vulnerability-scanner/config/persistence-daemon-check` — sin `gh-token-monitor` ni
      chequeo de daemons de persistencia en la documentación de la skill.
- [ ] `ws-security-testing/{fuzzing-property-based, multi-instance-rate-limit,
      compression-dos-test, memory-exhaustion-test, connection-exhaustion-test}` — los cinco
      tests de fuzzing/exhaustión no existen todavía. **Están marcados `n/a` (pre-implementación)
      en el propio `rules.yaml` de la skill**, así que se registran como pendientes conocidos,
      no como hallazgos. El rate limiting es hoy in-memory (`WeakMap`), no Redis cross-réplica.

## Drift

- [ ] `security-hardening-app/config/nextjs-version` — mismo hallazgo que la violación:
      la skill describe el mínimo `>=16.4.5` y el repo fija `16.4.3`.
- [x] `security-hardening-app/config/zod-4-prototype-pollution` y `config/zod-4-cuid-sqli` —
      verificados correctos: `zod@4.6.7` en `apps/web/package.json:62` y `^4.6.7` en
      `apps/worker/package.json:44`.

## Falsos positivos descartados

- [x] `blockchain-game-security/anti-pattern/csp-nonce-cache-poisoning` — el verificador lo
      marcó como anti-pattern incumplido. Es un falso positivo: la protección existe en
      `apps/web/src/security/csp/csp-config.ts:35` (`sanitizeNonce()`) y se aplica en la
      línea 54. La regla está mal categorizada, no incumplida.
- [x] `self-security-audit/config/coverage-target` — reportado como drift porque el patrón
      `95.*lines|90.*branches` aparece en un **comentario** de `contracts/foundry.toml:55`.
      Un comentario no es configuración activa: la regla no es verificable tal como está
      escrita y debería retargetearse a un artefacto real de cobertura o retirarse.

## N/A justificadas por decisión del proyecto

- [x] `mcp-security` — 52 reglas `n/a`: CryptoDuels no implementa servidores MCP; los
      clientes MCP se migraron a CLI/skills el 2026-09-09. Las reglas existen para detectar
      reintroducciones.
- [x] `rag-security` — 41 reglas `n/a`: no hay pipeline RAG. `codegraph` es un grafo SQLite
      local y `engram` usa FTS5, ninguno es un vector store.
- [x] `vulnerability-scanner/config/socket-dev` — reemplazado a propósito por equivalentes
      OSS, según el propio `security-audit.yml`.
- [x] `slither-analysis/hatchling-build` — herramienta externa (pip/Python), fuera del código
      del monorepo.
- [x] `self-security-audit/config/aderyn` y `config/4-invariants` — `contracts/aderyn.toml`
      existe y las cuatro invariantes están implementadas en
      `contracts/foundry/invariant/` (`AccountingInvariant`, `InDuelConsistency`,
      `FeeExactness`, `VRFIdempotency`).

## Conclusión

Ocho skills con contenido alineado al código (`bountyforge`, `compliance-check`,
`defi-security`, `mcp-security`, `rag-security`, `threat-model`, `aderyn-analysis` y
`ws-security-testing` salvo tests pre-implementación). El resto son brechas ya conocidas y
documentadas, no regresiones introducidas por este refresh: Semgrep/OZ Monitor/code freeze
no existen en CI, `slither-check-upgradeability` es un gap declarado, y el único bloqueante
real es la versión de Next.js, que es una decisión de dependencias ajena a este pipeline.

Verify-skills no bloquea la automatización: el único item accionable aquí queda como decisión
del director en el PR.
