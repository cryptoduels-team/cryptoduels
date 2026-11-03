# Biome harness hardening

Cerrar la brecha entre el lint que tenemos y el lint que la guía 2026 exige: **una regla que avisa y no falla no es un guardrail**.

## Specs

- **S1**: `pnpm lint` debe fallar cuando queda código muerto. Hoy `noUnusedImports` y `noUnusedVariables` están en `warn` y hay **33 violaciones en 14 archivos, 10 de producción**; el comando sale 0 igualmente.
- **S2**: lo que se importa debe estar declarado. `apps/web/app/api/log/route.ts` importa `zod` y `apps/web/package.json` no lo declara: funciona por hoisting de pnpm.
- **S3**: las dependencias circulares deben ser visibles. El escáner de proyecto de Biome encuentra **27**; `check:layers` no las ve porque solo vigila imports de `domain/` hacia fuera.
- **S4**: los imports deprecados deben ser visibles. `MutableRefObject` está deprecado en React 19 (`RefObject` ya es mutable).
- **S5**: los domains `next`, `react` y `playwright` deben estar activos, con override para los hooks de vitest en `*.wire.test.ts`, que el domain de React confunde con hooks de React.
- **S6**: las reglas del domain `project` que no aplican a este árbol se apagan **con razón escrita**: `useImportExtensions` (3.975 violaciones; los imports van sin extensión a propósito), `noUnresolvedImports` (el escáner no sigue los re-exports de tipos de React), `noPrivateImports`.
- **S7**: los `noUndeclaredEnvVars` quedan en `warn` con la deuda contada: **64 variables leídas y no declaradas en ningún task de `turbo.json`**, 18 de ellas en código de app. Declararlas cambia el comportamiento de la caché de Turbo y merece su propia medición.

## Tasks

| ID | Spec | Ruta | Commit |
|---|---|---|---|
| T1 | S1 | inline | `chore(lint): remove the dead imports and variables` |
| T2 | S2 | inline | `fix(web): declare the packages we import` |
| T3 | S3, S4 | inline | `refactor(worker): break the import cycles` |
| T4 | S5, S6, S7 | inline | `chore(lint): turn the warnings into gates` |

## Log

**L1** (director): «procede con la propuesta, aplicando mejores prácticas y estándares de 2026»

**L2** (medición previa, 2026-11-03): config actual → 0 errores, 52 warnings, 527 ms. `project: recommended` → 0 errores, 53 warnings, 1.818 ms. `project: all` → 169 errores, 1.890 ms.

**L3** (decisión): el ratchet de los 27 ciclos se paga **antes** de activar la regla. Activar `noImportCycles` con 27 violaciones deja el repo en rojo y el gate pierde sentido el primer día.

**L4** (hallazgo): los 27 ciclos eran **una ruta de import obsoleta**, no un problema de diseño. `HandlerDeps` vive en `types.ts` y `sendError`/`sendMessage` en `send-messages.ts`; los comandos los importaban desde `handlers.ts`, que a su vez importa los comandos. Repuntar 11 imports deja 4 ciclos, y dos repuntes más dejan 0.

**L5** (hallazgo): `pnpm --filter specs add` falla con `EPERM` sobre el staging de `@graphprotocol/graph-cli` en Windows; `--ignore-scripts` lo resuelve. El lockfile lo reescribe solo `pnpm`, nunca a mano.

**L6** (decisión): `noUndeclaredEnvVars` en `warn`, no en `error`. Son 64 variables (190 diagnósticos) y declararlas en `turbo.json` cambia las claves de caché. Se cuenta aquí y se mide en su propio PR.
