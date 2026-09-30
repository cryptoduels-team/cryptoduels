# Verify-skills — Grupo security (2026-09-29)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.

Run de update-skills --deep --group security (automatización). Verificación ejecutada por
3 sub-agentes verify-skills (--no-agents, read-only) sobre porciones 5+4+4 de las 13 skills
del grupo.

## Resumen ejecutivo

| Métrica | Valor |
|---------|-------|
| Skills del grupo | 13 |
| **Actualizadas en este run** | **4** (security-hardening-app, blockchain-game-security, vulnerability-scanner, bountyforge) |
| SKIP por idempotencia | 9 (modificadas ≤7 días sin delta posterior que las afectara) |
| VIOLATION reales | 0 (4 alertas descartadas como falso positivo) |
| Drift | 1 (warn, decisión de producto documentada) |
| NOT_IMPL | 47 (gaps de CI/pre-implementación, ver lista) |
| Estado grupo | **Aprobado** — sin violaciones reales; drift de versiones corregido |

### Delta de research verificado (fuentes primarias, verificado por el orquestador)

| Librería | Última estable (fuente) | Acción |
|---|---|---|
| Slither | 0.11.6 — sigue "Latest" (https://github.com/crytic/slither) | Sin cambios |
| Aderyn | 0.6.8 (22 ene) — Latest (https://github.com/Cyfrin/aderyn/releases) | Sin cambios |
| OpenZeppelin | 5.7.0 (29 jul) — Latest; breaking changes ya documentados (https://github.com/OpenZeppelin/openzeppelin-contracts/releases) | Sin cambios |
| Zod | 4.6.5 — Latest (https://github.com/colinhacks/zod/releases/tag/v4.6.5) | Sin cambios |
| MCP spec | 2026-07-28 — Latest (https://github.com/modelcontextprotocol/modelcontextprotocol/releases/tag/2026-07-28) | Sin cambios |
| **Next.js** | **16.3.6 (22 sep): fix GHSA-vcvr-r3jv-pc5j RCE en next/og ImageResponse (https://github.com/vercel/next.js/releases/tag/v16.3.6); 16.3.7 (29 sep) bugfix backport (https://github.com/vercel/next.js/releases/tag/v16.3.7)** | **Actualizadas 2 skills** |
| **Semgrep** | **1.178.0 (23 sep) (https://github.com/semgrep/semgrep/releases/tag/v1.178.0)** vs 1.177.0 en skill | **Actualizada 1 skill** |
| **CVSS** | **v4.0 especificación vigente de FIRST (https://www.first.org/cvss/v4.0/specification-document)** vs guide en 3.1 | **Actualizada 1 skill** |

> Research por sub-agentes (Context7 + WebSearch): NETWORK_FAIL en los 4 Family Researchers
> y sus reintentos. La verificación externa se completó después desde el orquestador con
> fetch directo de fuentes primarias (resultados en la tabla anterior).

### Skills actualizadas — scores (rubrica objetiva, pre→post)

| Skill | Estado | Score pre | Score post | Highlights |
|-------|--------|-----------|-----------|------------|
| security-hardening-app | Actualizada | 75/100 (FAIL: versión) | 100/100 | Sección GHSA-vcvr-r3jv-pc5j (16.3.6) con impacto real en apps/web (4 archivos con `next/og`), 16.3.7 backport, `updated: 2026-09-29` |
| blockchain-game-security | Actualizada | 75/100 (FAIL: versión) | 100/100 | RULE RUN-5 ampliada con GHSA + 4 archivos afectados; rules.yaml `nextjs-version` target >= 16.3.6 |
| vulnerability-scanner | Actualizada | 75/100 (FAIL: versión) | 100/100 | Semgrep v1.178.0 (23 sep) en árbol de releases y footer "Verificado: 2026-09-29" |
| bountyforge | Actualizada | 75/100 (FAIL: estándar) | 100/100 | Nota de vigencia CVSS v4.0 en cvss-guide.md con URL FIRST; Phase 4 scoring 3.1/v4.0 según programa |
| aderyn-analysis | SKIP (idempotencia) | — | — | Modificada 22-sep; 0.6.8 sigue latest |
| compliance-check | SKIP (idempotencia) | — | — | Modificada 19-sep; RGPD/CRA sin cambios verificables |
| defi-security | SKIP (idempotencia) | — | — | Modificada 22-sep; OZ 5.7.0 sigue latest |
| mcp-security | SKIP (idempotencia) | — | — | Modificada 22-sep; spec 2026-07-28 sigue latest |
| rag-security | SKIP (idempotencia) | — | — | Modificada 22-sep; sin novedades OWASP confirmables |
| self-security-audit | SKIP (idempotencia) | — | — | Modificada 20-sep |
| slither-analysis | SKIP (idempotencia) | — | — | Modificada 22-sep; 0.11.6 sigue latest |
| threat-model | SKIP (idempotencia) | — | — | Modificada 19-sep |
| ws-security-testing | SKIP (idempotencia) | — | — | Modificada 22-sep |

> Las 4 actualizaciones fueron content-only (descripciones/secciones de conocimiento): la
> única regla con cambio en rules.yaml es `nextjs-version` (solo `description`; el `expect`
> regex no cambió), por lo que los resultados de verificación de abajo siguen vigentes.

## Tabla por skill (verify-skills)

| Skill | OK | Viol | NImpl | Drift | N/A | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| aderyn-analysis | 9 | 1* | 2 | 0 | 0 | 75% | Viol (*FP) |
| blockchain-game-security | 22 | 0* | 12 | 0 | 0 | 65% | Parcial |
| bountyforge | 7 | 0 | 0 | 0 | 0 | 100% | Completo |
| compliance-check | 4 | 0 | 1 | 0 | 0 | 80% | Completo |
| defi-security (contract-security) | 14 | 1* | 1 | 0 | 1 | 93% | Parcial |
| mcp-security | 0 | 0 | 0 | 0 | 39 | N/A | N/A (sin servidor MCP en el repo) |
| rag-security | 0 | 0 | 0 | 0 | 37 | N/A | N/A (sin pipeline RAG; 3 note) |
| security-hardening-app | 14 | 0 | 2 | 0 | 1 | 87% | OK |
| self-security-audit | 5 | 0 | 4 | 0 | 1 | 56% | Parcial |
| slither-analysis | 10 | 0 | 6 | 0 | 0 | 62% | Parcial |
| threat-model | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| vulnerability-scanner | 11 | 0 | 4 | 1 | 0 | 65% | Parcial |
| ws-security-testing | 13 | 0 | 0 | 0 | 6 | 57% | Parcial |

\* Las 4 VIOLATION detectadas fueron descartadas como falso positivo por el verificador (ver sección VIOLATION).

## VIOLATION (4 detectadas — 0 reales)

- [x] `require-with-string` — aderyn-analysis / defi-security · `contracts/foundry/invariant/VRFIdempotency.t.sol:102` · severidad error · **FP**: es archivo de test Foundry, no contrato de producción (la regla no distingue test vs source)
- [x] `unsafe-eval-production` — blockchain-game-security · `apps/web/src/security/csp/csp-config.ts:38` · severidad error · **FP**: condicionado a `isProd ? '' : " 'unsafe-eval'"` — solo dev
- [x] `ws-origin-validation` — blockchain-game-security · `apps/worker/src/ws/server.ts:37` (`noServer: true`) · severidad error · **FP**: `noServer` es necesario para la validación manual de origin en el upgrade handler; `allowedOrigins.isAllowedOrigin(origin)` en `server.ts:117`

## Drift (1)

- [x] `config/trust-policy` — vulnerability-scanner · severity warn · la skill espera `trust-policy` en `.npmrc`; fue **removida intencionalmente** por falsos positivos (`pnpm-workspace.yaml:24-27`: marcaba 8 deps transíticas legítimas y rompía `pnpm install`). Acción: reflejar la decisión en rules.yaml de la skill **(decisión en regla)**

## NOT_IMPL (47) con evidencia

### aderyn-analysis (2)
- [ ] `version-up-to-date` — regex exige `version_tracked` y `verified` en la misma línea; frontmatter YAML los pone en líneas separadas (`.pi/skills/aderyn-analysis/SKILL.md:9-10` — falsa alerta de la regla, no de la skill)
- [ ] `mcp-server-available` — `.github/workflows/aderyn.yml` no contiene `aderyn mcp`

### blockchain-game-security (12)
- [x] `game-sequence-validation` — sin validación explícita `WAITING→MATCHED→ACTIVE→RESOLVED` en `apps/worker/src/ws/` **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `ws-requestid-idempotency` — `requestId` es string genérico `z.string().min(1).max(64)` (`ws/schemas.ts:84`), no UUID ni dedup **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `csp-nonce-cache-poisoning` — target de la regla `apps/web/src/proxy.ts` no existe; el real es `apps/web/proxy.ts` (**regla con path incorrecto**) **(regla actualizada)**
- [x] `env-validation-zod` — `config/env-validator.ts:21` usa `required()`/`optional()` plain, sin Zod **(fixed 50506893)**
- [x] `npm-install-scripts-policy` — sin `allow-scripts` / `strict-peer-deps` en package.json **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `foundry-transient-storage` — 0 matches de `transient_storage` en tests foundry **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `zod-cuid2` — 0 matches `z.cuid2()` en `packages/shared/**` **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `zod-datetime-seconds` — 0 matches `z.iso.datetime()` en `packages/shared/**` **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `zod-compile-ws` — `z.compile()` solo en `ws-messages.compile.test.ts:19` (test), no en source **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `medusa-assert-cheatcodes` — sin Medusa.toml ni setup Medusa en el proyecto **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `foundry-expect-delegate-call` — 0 matches `expectDelegateCall` en `.t.sol` **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `oz-shortstring-eip712` — 0 matches `ShortString`/EIP712 name-version en contratos **(deferred — docs/verify-resolution-2026-09-30.md)**

### compliance-check (1)
- [x] `advisory-not-gate` — `docs/compliance.md` no contiene `advisory` / `not a gate` / `gaps are tracked` (grep 0 matches) — **acción: añadir la cláusula advisory al doc** **(implementado 0d8f35b8)**

### defi-security (1)
- [ ] 1 NOT_IMPL reportado (1 unk adicional) — sin detalle adicional del verificador

### security-hardening-app (2)
- [x] `config/zod-cuid2` — `z.cuid2()` no encontrado en `packages/shared/src/**` **(deferred — docs/verify-resolution-2026-09-30.md)**
- [ ] `anti-pattern/zod-merge-with-refinements` — `.merge(` no encontrado → **FP reclasificado OK**

### self-security-audit (4+)
- [x] `config/aderyn` — target `contracts/aderyn.yml` no existe; el real es `.github/workflows/aderyn.yml` (**regla con path incorrecto**) **(regla actualizada)**
- [x] `config/semgrep-owasp` — `.github/workflows/security-audit.yml` solo menciona semgrep en comentarios (líneas 5, 11); sin ejecución real **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/accounting-invariant-script` — target `scripts/**/*.ts` no existe; las invariantes viven en `test/invariants/accounting.test.ts` (**regla con path incorrecto**) **(regla actualizada)**
- [x] `config/code-freeze` — 0 matches `code-freeze` en workflows **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/certiK-or-equivalent` — 0 matches `certik` en workflows **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/foundry-invariant` — invariantes existen en `contracts/foundry/invariant/` pero sin flag `--lock-build` **(already-ok: invariantes existen)**
- [x] `config/medusa` — 0 matches `medusa.*fuzz` (Foundry sí, Medusa no) **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/oZ-monitor` — 0 matches; `security-audit.yml` declara reemplazo por equivalentes OSS **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/slither` — target Makefile no existe (proyecto sin Makefile) — **FP de la regla** **(regla actualizada)**

### slither-analysis (6)
- [x] `upgradeability-check` — grep `slither-check-upgradeability` en `.github/` → 0 **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `high-findings-block` — `slither.yml` sin `fail-on.*high`; la lógica está en `scripts/security-slither-wsl.sh`, no en el YAML (**regla apunta al archivo equivocado**) **(regla actualizada)**
- [x] `sarif-export` — `slither.yml` sube JSON raw: "Slither 0.11.6 does not emit SARIF natively" **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `python-version` — `slither.yml` sin `actions/setup-python` ni `python-version` **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `unindexed-event-address` — sin detector configurado (el código sí cumple: todos los events con `address indexed`) **(already-ok: código cumple)**
- [x] `costly-loop` — sin detector configurado (0 loops en `contracts/`) **(N/A: sin loops)**

### vulnerability-scanner (4)
- [x] `config/socket-dev` — grep `socket` en workflows → 0 (gap documentado en `security-audit.yml:4`) **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/semgrep-pro` — grep `semgrep --pro|--supply-chain` → 0 (se usa Semgrep OSS) **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/semgrep-guardian` — grep `guardian` → 0 **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `config/cross-validate-two-scanners` — grep `trivy|grype|osv` → 0 (solo pnpm audit + TruffleHog + cdxgen) **(deferred — docs/verify-resolution-2026-09-30.md)**

### ws-security-testing (0)
- [ ] Sin NOT_IMPL — 6 reglas marcadas N/A pre-implementación (fuzzing property-based, multi-instance rate limit, compression/memory/exhaustion tests) con controles ya configurados en código

### N/A por diseño
- [ ] mcp-security: 39 reglas N/A — el repo no implementa servidores MCP (migración a CLI/skills 2026-09-09)
- [ ] rag-security: 37 reglas N/A + 3 note — sin pipeline RAG propio (codegraph = grafo local/SQLite; Engram = FTS5)

## Follow-ups detectados (reglas con target/path incorrecto)

- [ ] blockchain-game-security / security-hardening-app: `apps/web/src/proxy.ts` → real `apps/web/proxy.ts`
- [ ] self-security-audit: `contracts/aderyn.yml` → real `.github/workflows/aderyn.yml`
- [ ] self-security-audit: `scripts/**` accounting invariant → real `test/invariants/*.test.ts`
- [ ] slither-analysis: `high-findings-block` apunta al workflow; la lógica vive en `scripts/security-slither-wsl.sh`

## Acción crítica — resuelta como corrección de review (R1-known-vuln)

- [x] **GHSA-vcvr-r3jv-pc5j parcheado en apps/web**: `next` actualizado de `^16.3.5` a `16.3.6` (paquete + `pnpm-lock.yaml`) — 4 archivos usan `next/og`: `app/opengraph-image.tsx`, `app/apple-icon.tsx`, `app/icon.tsx`, `app/_constants/branding.ts`. No se subió a `16.3.7` porque el `minimumReleaseAge: 1440` del repo lo rechaza (publicado 2026-09-29, corta el 2026-09-28) y no se debilita el control supply-chain; `16.3.6` (22 sep) contiene el fix y sí lo supera. Pendiente: subir a `^16.3.7` cuando cumpla 24h

## Notas del run

- [x] Research externo (Context7 + WebSearch) por sub-agentes: NETWORK_FAIL ×4 familias + reintentos; completado desde el orquestador con fetch directo a fuentes primarias (tabla de delta arriba)
- [x] `skill-sync` (`sync.mjs` + `--check`): OK
- [x] `pnpm run validate:skills`: OK — 127 skills, 114 rules.yaml, 1563 rules
- [x] Verify-skills (3 sub-agentes, read-only): 0 violaciones reales; resultados vigentes tras las 4 actualizaciones content-only
