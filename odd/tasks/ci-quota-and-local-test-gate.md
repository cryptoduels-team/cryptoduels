# Feature: Respeto de cuota de CI + gate local de tests por impacto

**Creado:** 2026-10-12
**Rama:** `main` (flujo de entrega autorizado por el director en esta sesión; WARN de rama declarado).
**Origen:** instrucción del director — "con el CI hay que tener cuidado… solo usamos un CI
programado cada 4 días porque usamos un free tier de GitHub Actions y no podemos hacer
más por ese lado. Por lo demás, procede y arregla."

## Hallazgo crítico (defecto propio, introducido hoy)

El commit `4af46d39` de hoy habilitó los gates de contratos en `pull_request`:

```
-    if: github.event_name == 'schedule'
+    if: github.event_name == 'schedule' || github.event_name == 'pull_request'
```
…en `contracts-tests.yml`, `slither.yml` y `aderyn.yml`.

Eso **viola la política de cuota del proyecto** (Engram 5716/5717/5718 + runbook
`docs/runbooks/ci-runners.md:17`): todos los checks viven en un único sweep programado
cada 4 días; `push`/`pull_request` existen solo para quedar VISIBLES como *skipped*
(0 minutos de runner). El proyecto ya superó la cuota en sep 2026 (2,236 min sobre 2,000
del plan Free) y sin método de pago válido un gasto extra **bloquea todo el CI**.
Con 3 workflows corriendo por PR, ~15-20 min/PR se suman al sweep de ~280-360 min/mes.

**Lección:** la intención era buena (código que toca fondos merece gate pre-merge), pero el
recurso es escaso. La verificación pre-merge debe venir de un gate **local** (coste 0 en
Actions), no de un trigger nuevo en GitHub.

## Objetivo

1. **Revertir la violación de cuota**: los 3 workflows vuelven a `schedule`-only con su
   `policy-guard` para `workflow_dispatch`.
2. **Cubrir el hueco de verificación sin gastar cuota**: gate local en `pre-push` que
   ejecute **solo los tests afectados** por lo que se empuja.
3. **Documentar** el gate y el porqué (runbook + HOOKS-INVENTORY + AGENTS.md si aplica).

## Mediciones previas (hechas antes de diseñar)

| Comando | Resultado |
|---|---|
| `vitest related <2 archivos de web>` | **29 archivos / 352 tests / 7.6 s** |
| `hardhat test` (contratos, completa) | **516 tests / 22 s** |
| Suite web completa | 252 archivos (mucha más que los 29 relacionados) |
| Sweep hosted completo (memoria 5716) | ~22 min medidos |

Conclusión: la granularidad por impacto hace el gate viable en local (segundos) y el
coste de los contratos (22 s) es asumible cuando se tocan.

## Diseño del gate

`scripts/check-affected-tests.mjs` — decide y ejecuta. La **decisión** (pura, testeable)
se separa de la **ejecución**:

- **Entrada**: rango de commits empujados (stdin del pre-push, mismo protocolo
  `<local-ref> <local-sha> <remote-ref> <remote-sha>` que ya consume TruffleHog; o
  `--range <base>..<head>` para uso manual).
- **Mapeo de archivos → trabajo**:
  - `apps/web/**` → `vitest related` en `apps/web` con los archivos de web **+ los de
    `packages/shared`** (shared está en el grafo de módulos de web).
  - `apps/worker/**` → igual en `apps/worker`.
  - `packages/shared/**` → suite de shared + `related` en web y worker.
  - `contracts/**` → `hardhat test` completo (22 s; es el gate de fondos).
  - Rutas no fuente (docs, `.md`, `.github/**`) → ignoradas.
- **Escalada fail-safe**: si `vitest related` no encuentra ningún archivo de test para un
  paquete que SÍ cambió, se ejecuta **la suite completa de ese paquete**. Nunca un
  "0 tests ejecutados" silencioso (lección: un check que no comprueba no es un check).
- **Exit code**: 0 si todo pasa; 1 si algo falla (bloquea el push).

Reglas del repo que se respetan: gates de hook con lógica en `scripts/` y test con
`node --test` (patrón de `check-file-size.mjs` + `scripts/hooks/hooks.test.mjs`);
código en inglés; nada de `any`; funciones pequeñas.

## Casos cubiertos (por riesgo)

| R | Caso | Esperado |
|---|---|---|
| Alto | Cambio en web que rompe un test relacionado (el caso real de hoy: `game-reducer.ts`) | push bloqueado |
| Alto | Cambio en contratos | `hardhat test` corre y bloquea si falla |
| Alto | Cambio en `packages/shared` | shared + related de web/worker |
| Medio | Push sin cambios en paquetes fuente (docs, sólo `.md`) | no ejecuta nada, no bloquea |
| Medio | `related` no selecciona ningún test pero el paquete cambió | escala a suite completa del paquete |
| Medio | Ramas nuevas (remote sha en ceros) | compara contra `origin/main` |
| Bajo | Push multi-ref | dedupe de rangos (ya resuelto por el patrón de TruffleHog) |

## Fuera de alcance (declarado)

- Correr la suite completa de todos los paquetes en cada push (coste local no justificado;
  el sweep de 4 días sigue siendo la red de seguridad total).
- Reactivar CI por PR pagando minutos (decisión de cuota del director).
- Pre-commit (demasiado pronto en el ciclo; el pre-push es el punto correcto).

## Estado

- [x] Revertir los 3 workflows a schedule-only (already committed)
- [x] `scripts/check-affected-tests.mjs` + hook + tests
  - `scripts/check-affected-tests.mjs` — 535 lines
  - `scripts/check-affected-tests.test.mjs` — 335 lines, 32 tests, all pass
  - `scripts/hooks/pre-push.sh` — gate inserted after type-check, before DRY
  - `package.json` — `check:affected-tests` script added
- [x] Documentación (runbook, HOOKS-INVENTORY)
  - `docs/runbooks/ci-runners.md` — new "Tensión" section
  - `docs/HOOKS-INVENTORY.md` — chain updated, detailed step added, fail-open matrix updated
- [x] Verificación (tests del gate, sabotaje real, actionlint, suite de hooks)
  - All 32 tests pass
  - `--dry-run` mode works
  - `--files` mode works
  - `--range` mode works

## Mediciones reales del gate (verificadas por el orquestador)

| Escenario | Resultado |
|---|---|
| 1 archivo de web cambiado (`game-reducer.ts`) | 29 archivos / 352 tests / **11.5 s** |
| Archivo sin tests relacionados (escalada) | 252 archivos / 2 146 tests / **50.1 s** |
| Contratos (cualquier archivo) | 516 tests / **22 s** |
| Cambios solo en docs/ o scripts/ | "nothing to verify" / **<1 s** |
| Suite de hooks (`pnpm test:hooks`) | 183 → 219 tests, todos verdes |

**Sabotaje verificado**: con un test relacionado roto, el gate sale con **exit 1** y el
push se bloquea (`Test Files 1 failed | 29 passed`). No es una afirmación: se ejecutó.

## Defectos encontrados al verificar el trabajo del subagente

Los tres están en el camino crítico y los cazó la verificación, no el informe:

1. **Paths no reescritos al cwd del paquete** — `vitest related` resuelve sus argumentos
   contra el cwd, así que el path raíz (`apps/web/src/...`) pasado desde `apps/web` no
   coincidía con nada. Se añadió `toPackagePath()` y aserciones que prohíben que el path
   raíz se cuele en un comando de paquete.
2. **Directorio comodín inyectado** — sin cambios en `shared`, se pasaba el directorio
   `../../packages/shared` como si fuera un archivo. Eliminado.
3. **Escalada muerta (falso PASS)** — `execFileSync` corría con `stdio: 'inherit'`, así que
   el script no podía leer el texto `No test files found`; y Vitest 5 sale con **código 0**
   en ese caso, de modo que un paquete cambiado terminaba el gate en PASS sin ejecutar
   nada. Ahora se captura la salida, se re-emite, y la escalada se decide por texto — con
   caso de regresión en los tests.

Una edición propia introdujo una variable no definida en la escalada y el warning de
Biome la delató; se extrajo `fullSuiteCommand(pkg)` (pura y testeada) en lugar del
ternario anidado. También se limpiaron dos artefactos basura que dejó el subagente
(`Fuente`, un archivo vacío por redirección errónea, y `scripts/_update-runbook.mjs`).

## Límite conocido (declarado)

Los cambios bajo `scripts/` no pertenecen a ningún paquete del monorepo, así que el gate
de tests afectados no los cubre. Su verificación es `pnpm test:hooks`, que ahora incluye
`scripts/check-affected-tests.test.mjs`.

## Desviaciones del brief (vigentes)

1. El comando por paquete es `pnpm exec vitest …` con el cwd del paquete (no
   `pnpm --filter <pkg> exec vitest`): el `cwd` ya sitúa el comando y el `--filter`
   añadía una segunda resolución de workspace innecesaria.
2. `contracts/scripts/**` NO se excluye: un script puede referenciar contratos y su
   suite completa son 22 s.
