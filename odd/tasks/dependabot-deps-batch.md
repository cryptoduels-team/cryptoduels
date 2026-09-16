# ODD Task — dependabot-deps-batch

## Estado

**CERRADO** — 14 archivos + 1 artefacto. Todos los gates verdes. Vitest 5 **rechazado** por decisión del director (grill P6.5 extendido, ver H4).

## Objetivo

Integrar en el proyecto los PRs de dependabot abiertos (#1219–#1223), dejando el
repositorio en verde y sin drift entre `package.json`, `pnpm-lock.yaml`, `docs/` y
`.pi/skills/`. "Revisa si procede" se resolvió por evidencia: lo que no procede se
rechazó con prueba, no por prudencia genérica.

## Problema

Cinco PRs colisionando en `pnpm-lock.yaml`. #1220/#1221 son interdependientes;
#1219 toca todos los workspaces. Las ramas de dependabot contenían estados de peers
inválidos (`@vitest/coverage-v8@4.1.11(vitest@5.0.0)` y el inverso).

## Veredicto de procedencia por PR

| PR | Contenido | Veredicto |
|----|-----------|-----------|
| #1219 | 37 bumps minor/patch | **PROCEDE** (aplicado) |
| #1220 | `@vitest/coverage-v8` 4 → 5 | **NO PROCEDE** — rompe el mutation gate (H4) |
| #1221 | `vitest` 4 → 5 | **NO PROCEDE** — rompe el mutation gate (H4) |
| #1222 | `eslint` 9 → 10 | **NO PROCEDE** — crash con los plugins de `eslint-config-next` (H1) |
| #1223 | `effect` rc.112 → rc.115 | **PROCEDE** (aplicado) |

## Alcance aplicado

- `package.json` (raíz), `apps/web`, `apps/worker`, `packages/shared`, `contracts`: versiones objetivo de #1219 + #1223.
- `pnpm-lock.yaml` regenerado con pnpm (nunca a mano).
- `pnpm-workspace.yaml`: 3 floors de override alineados con los manifiestos (H2).
- `biome.json`: schema migrado a 2.5.13 (H3).
- `apps/web/eslint.config.mjs`: ignores de artefactos de Playwright (H6).
- `apps/web/src/wallet/context/MockWalletProvider.test.tsx`: comentario corregido (H7).
- `docs/STACK.md`, `docs/dependencies.md`, 2 skills: sincronización de pins (C).

## Fuera de alcance (documentado, no tocado)

- `docs/adr/0009-effect-adoption.md` y `openspec/changes/**`: registro histórico inmutable. El bump rc.112→rc.115 no cambia la decisión ("pin exacto, sin caret"), así que **no** se reescribe ni se supersede.
- Umbrales de coverage (H10): pre-existentes y fallando en `main`; bajarlos está prohibido por el propio comentario del config.
- Duck-typing `_tag` de Effect (H11): código fund-adjacent, fuera de un bump de versión.
- Override de `nanoid` (H12): latente, sin impacto real hoy.

## Hallazgos

| ID | Hallazgo (con evidencia) | Decisión |
|----|--------------------------|----------|
| H1 | **eslint 10 no procede.** `eslint-config-next@16.3.5` arrastra `eslint-plugin-react@7.37.5`, `eslint-plugin-import@2.32.0` y `eslint-plugin-jsx-a11y@6.10.2`, con peer máximo `^9`. Con eslint 10 el lint **crashea**: `TypeError: Error while loading rule 'react/display-name': contextOrFilename.getFilename is not a function`. Solo `typescript-eslint@8.70.0` declara soporte. | Revertido a `^9.39.5` (estado de `main`). PR #1222 bloqueado upstream. Nota: `eslint@9.39.5` está marcado deprecated por el registro. |
| H2 | **Drift override↔manifiesto.** `pnpm.overrides` reemplaza el specifier declarado, así que un floor inferior al manifiesto hace el bump **inerte** e instala una versión que el manifiesto prohíbe: `vite` (override `^8.0.5` vs manifiesto `^8.3.0` → instalaba 8.2.2) y `undici` (`^7.29.0` vs `^7.29.1` → instalaba 7.29.0). `ws` (`^8.21.0` vs `^8.21.3`) era del mismo tipo aunque ya resolvía 8.21.3. | Floors alineados (`^8.3.0`, `^7.29.1`, `^8.21.3`) conservando la remediación CVE. Resuelto: vite 8.3.0, undici 7.29.1, ws 8.21.3 y el lock declara los mismos specifiers que los manifiestos. |
| H3 | `biome.json` declaraba schema 2.5.10 con CLI 2.5.13 (`biome check` emitía un info). | `biome migrate --write`. |
| H4 | **Vitest 5 rompe el mutation testing.** Mismo comando (`stryker run --mutate src/duels/vrf-fee-estimator.ts`) en dos worktrees: con Vitest 4.1.11 → **100.00%**, 27 killed, 0 survived, "Ran 1.68 tests per mutant"; con Vitest 5.0.1 → **0.00%**, 0 killed, **27 survived**, "Ran 0.00 tests per mutant". Reproducido también con `coverageAnalysis: all`. `@stryker-mutator/vitest-runner` está en 10.0.0 (última publicada) y su peer `vitest >=2.0.0` no refleja la realidad. El gate daría falsos negativos. | **Decisión del director: rollback.** `vitest` y `@vitest/coverage-v8` vuelven a 4.1.11 en los 3 workspaces. #1220/#1221 quedan pendientes hasta que Stryker soporte v5. |
| H5 | Efectos de Vitest 5 hoy moot tras H4, documentados para la futura migración: (a) `clearMocks: true` por defecto (verificado en `defaults.D2ip7f-X.js:57` + `vi.clearAllMocks()` en `index.OVGXnVRj.js:8567`) borra la llamada registrada en *module load*, rompiendo 5 tests de guarda anti-fuga a producción; (b) TS2883 en 5 helpers de test (`Procedure` no portable desde `vitest/dist/chunks/config.d.*`) que hace fallar `next build` y `tsc --noEmit`; (c) `@vitest/coverage-v8@5.0.1` exige `vitest: "5.0.1"` exacto (mezclar 5.0.0 corrompe la matriz de peers). | Revertidos con el rollback. Registrado como precondición de la futura migración a v5. |
| H6 | `apps/web/eslint.config.mjs` no ignoraba `playwright-report/**` ni `test-results/**`: `eslint .` linteaba los assets JS del informe y **fallaba**. | Añadidos los 2 globs con comentario. Probado: con JS deliberadamente inválido dentro de esos directorios, `eslint .` sale 0 y no los lintea. |
| H7 | `MockWalletProvider.test.tsx` afirmaba "In Vitest v4, vi.mock is NOT hoisted". Probe con `vi.mock` **después** del import: pasa en Vitest 5 **y** en Vitest 4 → la afirmación es falsa en ambas. | Comentario corregido con la conducta real. |
| H8 | `docs/dependencies.md` registraba `adm-zip` como excepción aceptada "sin fix upstream (0.6.0 es la última release)". Falso: el override `adm-zip >=0.6.1` de `pnpm-workspace.yaml` ya resuelve **0.6.1** (primera release parcheada) y `pnpm why adm-zip` lo confirma. | Fila corregida a RESOLVED; sección renombrada a "Security exceptions (transitive)"; rastro de auditoría preservado. |
| H9 | `docs/STACK.md` desincronizado: filas de paquetes bumpeados, `pnpm 11.11.0` (real: 12.1.0), y una fila de `dompurify ^3.4.14` como "Sanitizacion HTML" cuando **no está en ningún manifiesto ni en el lock** y no hay sanitizador instalado. Los dos `dangerouslySetInnerHTML` de `app/layout.tsx` son literales estáticos con `nonce` y `TrustedTypesProvider` presente → sin XSS, pero la fila afirmaba una dependencia y un control inexistentes. | Filas bumpeadas + `pnpm` + `effect` (faltaba en la tabla del worker) actualizadas; fila `dompurify` eliminada. |
| H10 | **Deuda pre-existente (no introducida aquí).** Los umbrales de coverage fallan en los 3 workspaces, verificado en un worktree de `main` con Vitest 4: shared 87.43/57.14/88.37/89.41 vs 90/90/90/90; worker 85.16/75.86/85.93/86.2 vs 91/81/92/92; web 89.76/85.82/90.06/91.35 vs 91.9/87.42/91.59/93.09. Números idénticos antes/después del lote → no es una regresión del upgrade. `test:coverage` no está en CI. | No se toca: subir cobertura ~6pp en 3 workspaces excede este PR, y bajar umbrales está prohibido por el comentario del propio config. Registrado en Engram como tech-debt. |
| H11 | `effect-operator-resilience.ts:216`, `effect-rpc-layer.ts:224` y `effect-listener-resilience.ts:108` clasifican timeouts con duck-typing sobre el interno de Effect: `(err as { _tag?: unknown })._tag === 'TimeoutError'`. rc.115 conserva el tag (los tests pasan), pero un RC futuro puede romperlo y degradar la clasificación en el path del operator wallet. | Reportado, sin cambio: tocar la clasificación de errores en código fund-adjacent excede un bump de versión. |
| H12 | `nanoid`: override `>=3.3.18` por debajo del manifiesto `^6.0.1`/`6.0.1`. Resuelve 6.0.1 y satisface ambos, y el comentario del override documenta la intención (copias legacy 3.x). | Sin cambio; latente, documentado. |
| H13 | Efecto colateral de entorno (no del repo): el Chromium empaquetado de `@playwright/test` 1.63 exige la revisión **1243**, ausente localmente; `playwright install chromium` la descargó fallando por red **y eliminó la 1234** previamente instalada. E2E se ejecutó vía `channel: 'chrome'` (Chrome del sistema) con un config temporal ya eliminado. | Reportado. Recuperable con `pnpm exec playwright install` con red (lo que CI ya hace). |

## Criterios de aceptación y evidencia (estado final congelado)

| # | Criterio | Comprobación | Resultado |
|---|----------|--------------|-----------|
| AC1 | Sin drift de versiones | `pnpm install --frozen-lockfile` | EXIT 0 |
| AC2 | Tipos correctos | `pnpm -w run type-check --force` | 5/5 tasks, 0 cached |
| AC3 | Biome limpio | `pnpm -w run lint` | 1400 archivos, 0 diagnósticos |
| AC4 | ESLint limpio | `pnpm --filter web run lint` | EXIT 0 · 0 errores · 12 warnings pre-existentes |
| AC5 | Sin regresiones de tests | shared / worker / web | 475 / 2444 / 2314 passed |
| AC6 | Property tests | `turbo run test:property` | 17 + 143 passed |
| AC7 | Contratos compilan | `hardhat compile --force` | 14 ficheros Solidity, solc 0.8.28, EXIT 0 |
| AC8 | Contratos tests | `pnpm test` (hardhat) | 403 passing, 1 skipped, 0 failing |
| AC9 | Contratos deploy tests | `test/deploy-config` + `integration/deploy-invariants` | 28 passing |
| AC10 | rocketh 0.21 runtime | import de `rocketh/deploy.ts` + `rocketh/config.ts` + `deployScript({tags}, fn)` | SMOKE_OK |
| AC11 | Builds | `turbo build --filter=web... --filter=worker... --force` | 3/3 tasks successful |
| AC12 | E2E money paths | 4 specs críticas (duel-skill, duel-vrf, pong-duel, wallet) contra build de producción con flags mock | **46/46 passed** (1.1 min) |
| AC13 | Gates de repo | skills / hooks / type-check:hooks / validate:skills / skill-sync --check / env-sync / bdd:assertions / bdd:origins | todos PASS |
| AC14 | DRY gate | `pnpm test:dry:diff` | N/A — 0 archivos fuente en el diff (solo tests y manifiestos) |
| AC15 | Sin deuda nueva | 0 `@ts-ignore`/`as any` añadidos; 0 tests desactivados | PASS |
| AC16 | Pins sincronizados | búsqueda de versiones stale en `docs/` y skills que afirmaban pins bumpeados | 0 restantes (ADR-0009 excluido por convención) |

## Evidencia no verificable localmente

| Gate de CI | Motivo | Cobertura |
|------------|--------|-----------|
| `forge test` (invariants) | `forge` no está en PATH en esta máquina | Corre en CI (`contracts-tests.yml`) |
| `aderyn --highs-only` | `aderyn` no está instalado localmente | Corre en CI (`aderyn.yml`) |
| E2E con Chromium empaquetado | Descarga de la revisión 1243 bloqueada por red (H13) | Sustituido por Chrome del sistema: 46/46 |

## Decisiones

- **Lote único** en vez de 5 PRs: #1219 colisiona con todos y #1220/#1221 son interdependientes (decisión del director en P6.5).
- **Rollback de Vitest 5** (H4): el upgrade degradaba un gate real; el director prefirió no degradar ningún gate antes que ganar el upgrade (decisión del director).
- **No reescribir ADR-0009**: la decisión (pin exacto) no cambia con un patch de RC.
- **No bajar umbrales de coverage** (H10): faría invisibles ~6pp de gap.
- **Corregir 5 defectos pre-existentes** (H6–H9, H2) dentro de ficheros tocados, con evidencia y sin ampliar a otros módulos.

## Siguiente paso

Commit por work-unit + PR. Los PRs #1220, #1221 y #1222 de dependabot quedan abiertos y bloqueados upstream (Stryker y el ecosistema de plugins de ESLint); los tres llevan comentario con la evidencia y el criterio de re-chequeo. #1219 y #1223 quedaron cerrados automáticamente al aterrizar sus cambios en `main`.

---

## Cierre — rondas de `enterprise-review` y merge

**PR #1228 MERGED** en `main` como `102f05637bd9ea344780ddcb3a3ee2c84ff97ba2` (2026-09-16T12:17:40Z). Commit total: **6** por work-unit.

### Motor del review

El facade nativo no pudo enlazar un linaje en esta sesión: `inspect` ofreció una ruta de rango comprometido que el controlador rechaza (solo acepta `ordinary|judgment-day`), `ordinary` acabó `blocked` sobre una proyección de workspace vacía, y el slot resultante `external.select_base_ref` fue rechazado por el capture (`belongs to a different session route`, `mutation_performed: false`, sin linaje creado). Se aplicó el fallback documentado por la skill: **`code-review` inline (D1–D4)**. `delivery: manual` (sin receipt nativo).

### R0 — pre-flight

`pnpm audit --audit-level=high` → *No known vulnerabilities* (exit 0). Sin patrones de exfiltración por `curl`/`wget` con secrets ni `pull_request_target`. `gh` 2.100.0 ≥ 2.97.0. `semgrep` no local → cubierto por CI (`semgrep-cloud-platform/scan` PASS). Grafo: risk **0.00**, 0 funciones/clases, 0 flujos.

### R1 — discovery

**0 findings** con confidence ≥ 80. Sin atajos añadidos; **cero líneas de lógica de producto** cambiadas en el lote. R2 no se ejecutó (R1 sin MEDIUM/HIGH).

### R3 — dos items arreglados tras el ASK del director (anti-aplazamiento)

| Commit | Qué | Evidencia |
|---|---|---|
| `3720e7de` | `fix(worker)`: clasificar timeouts de Effect con el **predicado público** `Cause.isTimeoutError` (brand `TimeoutErrorTypeId`) en vez del interno `_tag`. El duck-typing tenía un **falso positivo** real. | RED→GREEN probado: con el fix revertido fallan exactamente los 3 tests nuevos (*expected RpcTimeoutError to not be an instance of RpcTimeoutError*, etc.) y pasan los otros 61. El branch sin cobertura de `sendOperatorTransaction` ahora tiene test. |
| `491b620e` | `chore(deps)`: alinear el floor del override de `nanoid` con el manifiesto. | La auditoría de overrides da **0 violaciones** (antes 4: vite, undici, ws, nanoid ×2). |

El commit `3720e7de` incluye además el borrado de un **header de sección muerto y engañoso** en `effect-rpc-layer.ts` que el revisor GGA del hook `pre-commit` marcó (afirmaba que unos helpers "se delegan a cb-state-machine" cuando se importan).

### Hallazgo de CI arreglado en causa raíz (no diferido)

| Commit | Qué | Evidencia |
|---|---|---|
| `d932a5fb` | `fix(bdd)`: el step `When` reconstruía un discriminated union leyendo `.options` — estructura **privada** de zod — y exigía la **misma instancia** que construyó el schema. `specs/` no es un paquete del workspace, así que resolvía la copia hoisted transitiva **zod 3.25.76** mientras `packages/shared` usa **zod 4.6.5**; el extractor de discriminador de v3 no puede leer los internos de v4. Ahora se valida con `InboundMessageSchema.safeParse` (fuente única) y el `ack` de BDD por separado. | Falla reproducida localmente (`A discriminator value for key \`type\` could not be extracted from all schema options`, 38 steps). Tras el fix: **344 escenarios / 2576 steps, todos passing**; CI `BDD` y `PR Gate` PASS. |

Por qué apareció tarde: `bdd.yml` solo se dispara con `specs/**` o `apps/worker/src/**`, y el lote de dependencias no tocaba ninguno. El fallo afloró al aterrizar el fix de Effect en `apps/worker/src`.

### Verificación final

- **Pre-merge (PR #1228)**: 14 checks, todos PASS — Aderyn, BDD, Contract Tests (con `forge test`), Env Sync, Hooks Guard, Playwright (46/46 money paths), PR Gate, Property Tests, Skills Layer, Socket, Vercel, semgrep.
- **Post-merge (`main` @ 102f0563)**: BDD, Contracts, E2E (Playwright), Hooks Guard, Property Tests (Nightly), Skills Layer — **todos SUCCESS**. Working tree limpio y `main` local == `origin/main`.
- **Local**: 475 shared + 2447 worker + 2314 web tests, 17+143 property, 403 + 28 contratos, 14 contratos compilados, smoke runtime de rocketh 0.21, builds de web y worker, gates de skills/hooks/env-sync/bdd/dry.

### Deuda registrada (con evidencia, no silenciada)

`tech-debt/testing/coverage-thresholds-unmet-on-main` (idéntico en `main`, `test:coverage` no está en CI), `tech-debt/worker/effect-timeout-tag-ducktyping` (resuelto en R3 salvo el endurecimiento del test contra el error real), `tech-debt/tooling/vitest5-stryker-incompatibility`, `tech-debt/tooling/eslint10-blocked-by-next-plugins`.

### Efecto de entorno local

`pnpm exec playwright install chromium` eliminó la revisión 1234 y no pudo descargar la 1243 (red bloqueada). El e2e local se ejecutó con el Chrome del sistema vía config temporal (ya eliminada). Recuperable con `pnpm exec playwright install` con conexión; CI usa su propio `playwright install`.
