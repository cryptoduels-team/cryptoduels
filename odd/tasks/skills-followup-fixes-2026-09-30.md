# Feature: corrección de los hallazgos del deep refresh (10 PRs)

- **Estado**: done
- **Creado**: 2026-09-30
- **Cerrado**: 2026-09-30
- **Rama**: `chore/skills-followup-2026-09-30` (base `main` @ `8971a7c3`)
- **Alcance autorizado**: commit de seguimiento sobre `.pi/skills/**` (+ reportes verify). Sin cambios de dependencias, sin lockfile.

## Contexto

Auditoría de los 10 PRs del deep refresh semanal (ya mergeados): **10 altos / 14 medios / 11 bajos**.
Deuda de targets muertos (~42 reglas) queda FUERA de este commit → se abre como issues.

## Estándares aplicados (investigación 2026)

1. **Claude Platform Docs — `Skill authoring best practices`** (`platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices`, HTTP 200 verificado, fecha no determinada):
   - concisión: cada párrafo debe justificar su coste de token;
   - `description` ≤ 1024 chars, tercera persona, dice *qué hace* y *cuándo usarla*;
   - SKILL.md objetivo **< 500 líneas** (gate del repo: 800);
   - referencias **un solo nivel** desde SKILL.md; ToC en ficheros >100 líneas.
2. **Claims de versión machine-checkable**: toda afirmación de versión debe poder resolverse contra `package.json` / `pnpm-lock.yaml`, o ir marcada explícitamente como *ecosistema* y no como *estado del repo*.
3. **Contrato propio del repo**: `.pi/skills/verify-skills/SKILL.md` (`type: version` ⇒ `semver.satisfies(minVersion(declared), range)`; `type: anti-pattern` ⇒ *si encuentra → VIOLATION*).

## Convención nueva que introduce este commit (para evitar recaídas)

En toda tabla o línea que documente versiones usar **tres columnas separadas**:

| Package | Pin declarado (`package.json`) | Resuelto (`pnpm-lock.yaml`) | Último publicado (npm) |
|---|---|---|---|

Plantilla ya existente y correcta en el repo: `.pi/skills/landing-page-patterns/SKILL.md`
(`Project pin | Latest stable | Delta`) y `.pi/skills/seo/references/rules.yaml`
(`seo/nextjs-security-floor` con `expect` = pin real).

## Tareas

- [x] T1 — Rama feature creada
- [x] T2 — Lote A: design + backend (#1337, #1332)
- [x] T3 — Lote B: testing + web3 + patterns (#1341, #1340, #1339)
- [x] T4 — Lote C: frontend + security + blockchain + games (#1330, #1336, #1335, #1333)
- [x] T5 — Verificación: `validate:skills`, `skill-sync --check`, `test:skills`, grep de regresiones
- [x] T6 — Commit de trabajo (Conventional Commit) + reporte

## Hallazgos por lote

### Lote A — design (#1337) + backend (#1332)

| # | Sev | Hallazgo | Fix |
|---|-----|----------|-----|
| A1 | ALTO | `taste-skill/references/rules.yaml` — regla NUEVA `design-taste-frontend/next-image-response-rce`: `type: anti-pattern`, `target: apps/web/src/**/*.{tsx,ts}`, `expect: ImageResponse`, sev `error`. `apps/web/src/**` tiene **0** matches (vive en `apps/web/app/`) ⇒ siempre OK; y como anti-pattern marcaría como VIOLATION el uso legítimo de la API. | Cambiar `type: anti-pattern` → `type: version` con `expect: "next@>=16.3.6"` y `target: apps/web/package.json`, o eliminarla (ya cubierta por `seo/nextjs-security-floor`). Preferible: **eliminarla** por redundante. |
| A2 | MED | `taste-skill/references/rules.yaml` — `design-taste-frontend/next-version` sube `info`→`error` con `target: package.json` (raíz, **no declara `next`**) ⇒ NOT_IMPL eterno. Description: "project pins ^16.3.5" (real `^16.3.7`) y se contradice con "latest 16.3.7". | `target` → `apps/web/package.json`; description → pin real `^16.3.7`, latest `16.3.8` (2026-09-30). ¿Mantener sev `error`? Sí, ahora es evaluable. |
| A3 | MED | `web-design-guidelines/references/rules.yaml` — `next-resolved-version`: comentario "bump to 16.3.5", `expect: next@^16.3.6`, description "resolves ^16.3.5 (floor ^16.3.6)", real `^16.3.7`; `target: pnpm-lock.yaml` (YAML, el tipo `version` parsea JSON) ⇒ inejutable. | `target` → `apps/web/package.json`; `expect: next@^16.3.7`; description sin autod contradicción; comentario actualizado. |
| A4 | MED | `ws-protocol/references/rules.yaml` — `ws-dep-version` `expect` subido `^8.21.3`→`^8.22.0` contra pin declarado `^8.21.3` ⇒ **DRIFT**. Su propio `verify-backend.md:54` lo deja como "requiere decisión". #1340 resolvió lo mismo al revés (`ws@>=8.21.3`). | Relajar a `expect: ws@^8.21.3` (el floor de seguridad real; 8.22.0 no trae fixes de seguridad) + description que documente 8.22.0 como latest sin security fixes. **Coherente con #1340, sin tocar dependencias.** |
| A5 | MED | `resilience-patterns/references/rules.yaml:110` — `description` congelada en "rc.117 latest RC as of 2026-09-20" mientras cabecera (L4) y `note` (L111) ya dicen rc.118. | Actualizar `description` → rc.118 (`dist-tags.rc = 4.0.0-rc.118`, pin repo `4.0.0-rc.115`). |
| A6 | MED | 4 skills de backend afirman "viem **2.56.9 (latest)**"; #1340 afirma `2.57.1`. Cada uno cierto en su fecha; sin reconciliar en `main`. Lockfile `viem@2.56.7`. | Cambiar "latest" → "**último de la rama 2.56.x** (2.56.9, 2026-09-24); dist-tag `latest` = 2.57.1 (2026-09-29); el repo resuelve 2.56.7 por lockfile". Ficheros: `on-chain-event-listener/SKILL.md:40`, `operator-wallet-management/SKILL.md:56`, `duel-state-recovery/SKILL.md:47`, `saga-orchestration/SKILL.md`. |
| A7 | BAJO | `message-protocol-design/SKILL.md` — "Zod ^4.6 (**resuelve a 4.6.1**)": lockfile tiene `4.6.5`, npm latest `4.6.5`, no existe 4.6.1. | → "resuelve a 4.6.5". |
| A8 | BAJO | `verify-design.md` — 9 filas con prefijo `- [x] \|` ⇒ no se renderiza como tabla. | Quitar `- [x] ` de las 9 filas (mismo fix disponible para `verify-web3.md`, 8 filas → lo hace el lote B). |
| A9 | BAJO | `landing-page-patterns/SKILL.md` — "web-vitals 6.2.2 **(2026-09-29)**"; publicación real 2026-09-14. | → 2026-09-14. |

### Lote B — testing (#1341) + web3 (#1340) + patterns (#1339)

| # | Sev | Hallazgo | Fix |
|---|-----|----------|-----|
| B1 | ALTO | `react-component-testing/SKILL.md` — columna **"Versión actual (repo)"** cambiada de correcta a incorrecta: `5.0.1`→`5.0.2`, `30.1.0`→`30.1.1`. Lockfile: `vitest@5.0.1`, `jsdom@30.1.0`. El propio body admite que corrigió las reglas que esperaban esos valores *del ecosistema*. | Restaurar `5.0.1` / `30.1.0` en la columna del repo; mover `5.0.2` / `30.1.1` a "Última estable (ecosistema)". |
| B2 | ALTO | Mismo error como "Stack CryptoDuels" en 6 ficheros: `mutation-testing.md`, `property-based-testing.md`, `tdd-per-layer.md`, `9-vitest-4-features.md`, `testing-patterns/SKILL.md`, `testing-patterns/references/vitest-v5-config.md` (título `pin: vitest@^5.0.2`). | `vitest` → 5.0.1 instalado / 5.0.2 última; `fast-check` → 4.10.1 instalado / 4.10.2 última. |
| B3 | MED | `solidity-testing/SKILL.md` — presenta Hardhat **3.18.0** como framework instalado (cabecera + tabla `Framework`). Real `^3.17.0` / lockfile `hardhat@3.17.0`. El mismo PR lo acierta en `contract-invariant-testing`, `foundry-fuzz-testing`, `vitest-worker-testing`. | Alinear: "Hardhat 3.18.0 (latest, 2026-09-24); proyecto instala 3.17.0". |
| B4 | ALTO | `frontend-web3/SKILL.md` (item 4) y `ronin-waypoint-integration/SKILL.md` §9 documentan `useDepositFunds()` de `@privy-io/react-auth` **sin decir que no está instalado** (0 en package.json, 0 en pnpm-lock). | Añadir caveat explícito: "requiere `pnpm add @privy-io/react-auth`; **no es dependencia del proyecto hoy**". |
| B5 | ALTO | `rns-integration/SKILL.md:42` — afirma que `TantoEmbeddedWidget`, `useTantoModal` son "0.0.6+ … unavailable via the npm package". El instalado es **0.0.5** y **los exporta** (`dist/types/index.d.ts:7-9`); #1340 los añade como código drop-in en `frontend-web3`. | Corregir la caveat: ambos disponibles desde 0.0.5; el resto de "0.0.6+" (multi-injected discovery) verificar antes de afirmar. |
| B6 | ALTO | `error-handling-patterns/SKILL.md:122` — "viem 2.57.0 … **sin breaking changes**" (absoluto). #1340 documenta `entrypoints` eliminados + `logIndex` bigint→number. `money-decimal-handling` (mismo PR) sí califica "relevantes". | Cualificar: "sin breaking changes **relevantes para error handling**" + nota de que 2.57.x sí rompe entrypoints/`logIndex` (cruce a § de web3). |
| B7 | BAJO | `verify-web3.md` — 8 filas con prefijo `- [x] \|` (mismo defecto que A8). | Quitar prefijo. |
| B8 | BAJO | `playwright-best-practices/references/rules.yaml` y `test-driven-development/references/rules.yaml` — `target: package.json` (raíz) para deps que viven en `apps/web/package.json` ⇒ NOT_IMPL permanente. | Retarget a `apps/web/package.json` (verificar antes dónde vive cada dep). |

### Lote C — frontend (#1330) + security (#1336) + blockchain (#1335) + games (#1333)

| # | Sev | Hallazgo | Fix |
|---|-----|----------|-----|
| C1 | ALTO | **Caos de versiones Next** en el grupo frontend: `next-cache-components` latest `16.3.5` (fecha "Sep 13", real 2026-09-11), `next-upgrade/rules.yaml` `version-latest` `^16.3.5`, `next-best-practices` `expect ^16.3.6` + 16.3.5 datado "2026-09-22", `nextjs16-skills` `expect ^16.3.2`, `gsap-performance` metadata `16.3.5`, `core-web-vitals`/`nextjs-rate-limiting` `16.3.6`. Real: pin `^16.3.7`, último `16.3.8` (2026-09-30). Ninguno menciona 16.3.7/16.3.8. | Normalizar a la convención de 3 columnas: pin `^16.3.7` · resuelto `16.3.7` · npm latest `16.3.8` (2026-09-30). Corregir fechas: 16.3.5=2026-09-11, 16.3.6=2026-09-22, 16.3.7=2026-09-29. |
| C2 | ALTO | `sileo-toast-notifications/references/rules.yaml` — `anti-pattern-direct-import` con `target: apps/web/src/domain/**/*.{ts,tsx}`; **`src/domain/` no existe** ⇒ regla `error` muerta (siempre OK). El target anterior marcaba a los wrappers legítimos. | Retarget a `apps/web/**/*.{ts,tsx}` **excluyendo** `shared/lib/notify.ts` y `shared/lib/toast.ts`, o convertir a `pattern` sobre el wrapper. Verificar traslado óptimo. |
| C3 | MED | `nextjs16-skills/SKILL.md:284` — texto corrupto `pre-stable**移ó**` (carácter CJK; debía ser "pasó"). | → "pre-stable pasó". |
| C4 | MED | `next-best-practices/references/rules.yaml` — `version-next` `expect: next@^16.3.6` con description "usa Next.js 16.3.6"; el PR introdujo una regla `error` que su propio `package.json` incumplía (ya resuelto al azar por `^16.3.7`). | `expect: next@^16.3.7`; description → pin real. |
| C5 | MED | 8 `rules.yaml` con `target: apps/web/next.config.ts` — **no existe** (real: `apps/web/next.config.mjs`). Detectado por `verify-frontend.md` y `verify-devops.md` y no corregido. | Retarget a `apps/web/next.config.mjs` en: `core-web-vitals` (3), `next-best-practices` (3), `next-cache-components` (2), `deploy-to-vercel` (3 — fuera de alcance de PRs, incluir igualmente). |
| C6 | MED | #1336 — `blockchain-game-security/SKILL.md` afirma que **4** ficheros "all import `ImageResponse`" incl. `app/_constants/branding.ts`; ese fichero solo lo menciona en un comentario. `security-hardening-app` dice "three files" (correcto). | → "three files" (imports reales) + mencionar `branding.ts` como referencia, no import. |
| C7 | MED | #1336 — `blockchain-game-security/SKILL.md:324` "CryptoDuels: **on ^16.3.5** ✅"; pin real `^16.3.7`. | → `^16.3.7`. |
| C8 | MED | #1335 — Hardhat escrito como pin del proyecto en 3 sitios: `uups-proxy-patterns/SKILL.md:373` "`^3.18.0` as project pin", `solidity-ronin/SKILL.md` frontmatter "Hardhat ^3.18.0", `solidity-ronin/references/rules.yaml` "(Hardhat ^3.18.0…)". Real `^3.17.0` / lockfile `3.17.0`. | → "latest 3.18.0 (2026-09-24); proyecto instala ^3.17.0". |
| C9 | MED | #1333 — `add-game/SKILL.md:298` "New game contracts: `pragma solidity 0.8.37`" + regla `0\.8\.(28\|37)`; `contracts/hardhat.config.ts` fija `version: '0.8.28'` sin multicompilador ⇒ no compila. | Guidance → "pragma 0.8.28 (pin del toolchain); subir el pin de solc en `hardhat.config.ts` **antes** de usar 0.8.37". Regla → mantener `0\.8\.28` o ampliar solo con nota. |
| C10 | MED | #1333 — `add-game/SKILL.md:280` heading `## 9C. Hardhat — Project 3.14, Latest 3.18`; el proyecto pinnea `^3.17.0`. Misma línea de stack: "Next.js 16.3.5" (real `^16.3.7`). | → `Project 3.17` y Next `^16.3.7`. |
| C11 | BAJO | #1336 — `vulnerability-scanner/SKILL.md:152` — línea nueva con 5 espacios frente a 6 del resto (árbol Markdown desalineado). | Igualar sangría. |
| C12 | BAJO | #1330 — `core-web-vitals/SKILL.md` presenta `web-vitals` como "pin 6.2.2"; **no es dependencia de ningún workspace** (0 en package.json, 0 en lockfile). | Reetiquetar como "versión objetivo del ecosistema (no instalada)". |
| C13 | BAJO | #1333 — `framer-motion-game-animations` dice latest `13.4.5`; #1337 dice `13.4.6`. | → 13.4.6 en `framer-motion-game-animations` (npm latest confirmado). |
| C14 | BAJO | #1330 — `verify-frontend.md` suelta 2 findings de código sin issue: `HistoryContent.tsx` `useMemo` manual con React Compiler, `DataTable.tsx` sin `manualFiltering`. | **No corregir aquí** — abrir issues (fuera del alcance `.pi/`). Marcar en el reporte. |

## Fuera de alcance (issues, no commit)

~42 reglas con target muerto no listadas arriba (`railway.json` ×9, `github-actions-templates` ×2,
`turborepo-monorepo` `pnpm@12.1.0` ×4, `package.json` raíz sin dep declarado, `contracts/foundry/**` ×12),
paths absolutos locales en `agent-browser` / `expect-cli`, y C14.

## Evidencia de commits

| Commit | Contenido |
|---|---|
| `b7098757` | `fix(skills): correct version claims and dead rule targets` — 51 ficheros, +175/−138, 100% `.pi/**` |
| `b1a5d915` | `docs(skills): record follow-up fix evidence` — esta feature doc |
| `dc8279b3` | `docs(skills): record skills refresh merge evidence` — feature doc del merge de los 10 PRs |
| `95aa2d42` | `fix(skills): retarget dead rule paths and local absolutes` — deuda D1-D5, 7 ficheros, +34/−42 |

**Entrega**: PR **#1358** `fix(skills): correct version claims and dead rule targets` (acumulado +451/−180).
PR **#1359** `feat(repo): add YAML issue forms` **mergeado** como `38b289c4` — los tres forms
(`bug`, `tech-debt`, `config`) ya estan en el default branch.

**Issues de deuda**: el usuario decidio **no abrir issues** y resolver directamente lo
resoluble. D1-D5 aplicados en `95aa2d42`. Quedan sin resolver los dos hallazgos de
codigo, deliberadamente:

- `apps/web/src/shared/ui/DataTable.tsx` — missing `manualFiltering`. **No es bug**: no
  existe `columnFilters` / `onColumnFiltersChange` / `globalFilter` en todo `apps/web`,
  el filtrado lo hace la app (`applyFilter(duels, table.activeFilter)`), asi que la flag
  seria un no-op y anadiria ruido. Sin evidencia de defecto → no se toca.
- `apps/web/src/history/ui/HistoryContent.tsx:39,43` — dos `useMemo` con el React
  Compiler activo (`reactCompiler: true`, `babel-plugin-react-compiler ^1.0.0`).
  Redundantes en principio, pero es un refactor de `apps/web` que exige el gate de
  `react-doctor` (score >= 95) + tests, y este PR no toca codigo. → cambio aparte.

Ejecución: writers en serie por lote (A, B, C1, C2) + correcciones inline del orquestador.

### Defectos introducidos por los writers y corregidos antes del commit

1. `solidity-testing/SKILL.md` — al enmarcar "el proyecto instala 3.17.0", el paréntesis siguiente atribuía al 3.17.0 los features del 3.18.0 (`EDR v0.22.0`, test profiles). Reatribuidos en la cabecera y en la tabla `Framework`.
2. `saga-orchestration/SKILL.md` — la `description` del frontmatter se alargó a 1117 chars (límite 1024) **y se le rompió un paréntesis**. Compactada y balanceada.
3. `ws-protocol/SKILL.md:99` — `Required deps: ws@^8.22.0` contradecía la regla recién relajada a `^8.21.3`. Alineado.
4. C4 (`next.config.ts` → `.mjs`) estaba infradimensionado en el reparto: 4 ficheros previstos, 8 reales. Los 3 restantes (`nextjs16-skills`, `nextjs-rate-limiting-protection`, `pwa-mobile-optimization` — 6 ocurrencias) cerrados inline.
5. Cuatro cabeceras `Verificado: 2026-09-28` pasaban a citar un release del 2026-09-30. Subidas a `2026-09-30`.
6. `redesign-skill/SKILL.md` — pin `^16.3.5` / latest `16.3.7`: mismo defecto que C1, detectado en la verificación y fuera del recuento inicial de 35.

## Verificación final

| Check | Resultado |
|---|---|
| `pnpm run validate:skills` | OK — 127 skills, 114 rules.yaml, **1568 rules** (era 1569; −1 por la regla `next-image-response-rce` eliminada) |
| `node .pi/skills/skill-sync/assets/sync.mjs --check` | `AGENTS.md is in sync` |
| `pnpm run test:skills` | **51/51 pass** |
| Alcance | 100% `.pi/**`, 0 ficheros fuera |
| SKILL.md > 800 líneas | 0 |
| Regresiones (10 clases de defecto) | todas a 0 |

Hooks: `Audit-allowlist expiry gate` OK · `GGA review` (`.pi/skills/**` excluido) OK · `TruffleHog` 0 secretos · `commitlint` OK (primer intento rechazado: header 86 > 72 chars).
