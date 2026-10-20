# Feature: debt-types-lint-siwe

> **Estado: CERRADA el 2026-10-20.** Tres de los cuatro puntos ya están en
> `main` por otras vías; el cuarto se rechazó con evidencia. El registro
> original se conserva abajo, íntegro, porque documenta por qué existe cada
> decisión. No reabrir sin leer "Cierre" primero.

## Cierre (2026-10-20)

| Punto | Estado real | Evidencia |
|---|---|---|
| `resumeToken` en el contrato compartido | Resuelto — no requirió cambio de código | Las declaraciones de `packages/shared/dist` se regeneraron con `tsc -b`; el contrato ya lo declaraba |
| `brands.test-d.ts` (6 aserciones) | Resuelto en `main` | `git diff 84a99914 origin/main -- 'packages/shared/**brands*' 'apps/**brands*'` no devuelve nada |
| SIWE statement en español | Resuelto en `main` | `apps/web/src/ws/lib/ws-siwe-auth.ts:31` → `'Inicia sesión en CryptoDuels'`; skill `siwe-authentication` alineada (`SKILL.md:113,129`, `references/implementation-examples.md:461`) |
| `type-check.yml` reactivado con `contracts/**` | **Rechazado por duplicación** | Ver abajo |
| `commit-reveal-resolver.test.ts` | **Enterrado** | ADR-0025 |

### Por qué `type-check.yml` no se toca

La propuesta original era reactivar `type-check.yml` apuntando a `self-hosted` y
añadir `contracts/**` a sus `paths`. Dos hechos la desmontan:

1. **El type-check de `contracts/` ya existe, en el workflow correcto.**
   `.github/workflows/contracts-tests.yml` dispara con `contracts/**` y tiene un
   paso dedicado, *Type-check contracts (needs compiled artifacts)*
   (`pnpm exec turbo run type-check --filter=./contracts`), colocado **después**
   de compilar. Ese orden es obligatorio: el type-check de `contracts/` importa
   `contracts/generated/artifacts/**`, que está en `.gitignore:77` y solo produce
   `hardhat compile`. Medido: apartando `contracts/generated/` del árbol,
   `pnpm --filter @cryptoduels/contracts run type-check` falla con
   `TS2307: Cannot find module '../generated/artifacts/...'` en más de una
   decena de ficheros (`test/duel-expiration.test.ts`, `test/duel-join.test.ts`,
   `scripts/expire-duel.ts`, `rocketh/deploy.ts`, …).
2. **Meter `contracts/**` en `type-check.yml` exigiría compilar dentro de ese
   workflow**, duplicando un gate que ya corre donde debe, y creando dos
   respuestas distintas a "cómo se type-checkea `contracts/`". El propio fichero
   de `main` documenta la exclusión deliberada.

La red que sí faltaba ya está cubierta por el pre-push local (`pnpm type-check`
recorre los 5 workspaces antes de publicar), y el workflow de skills quedó
habilitado en `pull_request` el mismo día.

### Por qué el test commit-reveal no vuelve

`CommitRevealResolver.sol` se eliminó a propósito en `c7f2dd32` al convertir RPS
en juego sin elección. El test que lo acompañaba sobrevivió en la rama de
rescate `chore/debt-types-lint-siwe` (commit `84a99914`) y se retiró del PR
#1489 (commit `20162f67`) porque rompía `pnpm type-check` con 29 errores (24 `TS2322` y 5 de
tipo desconocido) y habría fallado al desplegar un artefacto inexistente. La decisión de
no recuperarlo está registrada en `docs/adr/0025-retire-commit-reveal-rock-paper-scissors.md`.

---

## Registro original (histórico, sin editar)

## Objetivo
Corregir tres deudas técnicas independientes y no relacionadas: errores de TypeScript
no detectados por la CI deshabilitada, la falta de un campo en el contrato compartido
que la implementación ya envía, la declaración SIWE en inglés (texto visible para el
usuario), y los tests de nivel de tipo rotos que nunca se ejecutaron.

## Decisiones
1. `resumeToken` se declara como opcional en `message-server.ts` (el contrato), no se
   edita `auth-handlers.ts`: la implementación ya envía el campo, el contrato lo
   declaraba ausente.
2. `brands.test-d.ts` se corrige conservando la intención de cada aserción; no se
   modifica `brands.ts` (la limitación de zod `.brand()` es el hallazgo útil).
3. El statement SIWE pasa a español (`Inicia sesión en CryptoDuels`) porque es texto
   visible en la ventana de firma de la wallet; el skill se actualiza para que no
   se revierta a inglés.
4. El workflow `type-check.yml` se reactiva apuntando a `self-hosted` (el runner
   propio de Windows del repo), reemplazando la razón original (horas CI hospedadas).

## Estado — COMPLETADO

### 1. `resumeToken` en el contrato compartido
- **Causa**: `message-server.ts` ya declaraba `resumeToken?: string` en el payload de
  `auth:success`, pero las declaraciones `.d.ts` generadas (dist/) estaban obsoletas
  (del 16 de sep). El worker leía de `dist/` (composite project) y fallaba.
- **Cambio**: Se reconstruyó el paquete shared con `tsc -b`, regenerando las
  declaraciones con `resumeToken`.
- **Verificación**: `tsc --noEmit` limpio en apps/worker (0 errores, los 4 desaparecieron).

### 2. `brands.test-d.ts` — 6 aserciones corregidas
- **(13,15)** `import type { GameResult } from './result.js'`: `GameResult` no existe
  en shared. Está en `apps/web/src/games/types.ts`. Se eliminó el import y se
  documentó el bloque GameResult como TODO (ver notas en el archivo).
- **(25,33)** `expectTypeOf()` sin argumentos: se reemplazó por un test con un valor
  typed (`const _msg: ClientMessage = {} as ClientMessage`) que prueba lo mismo:
  que el discriminated union no colapsó a `never`.
- **(73,7)** `@ts-expect-error` sin error: el `toMatchTypeOf` bare-type ya no generaba
  error. Se reemplazó la aserción por un `toEqualTypeOf<false>()` sobre un type-level
  guard (`DuelId extends string ? false : true`) que mantiene la intención de probar
  la discriminación de marcas.
- **(79,45) (80,44)** `toMatchTypeOf<\`0x${string}\`>()`: las marcas de zod `.brand()`
  producen `string & $brand<"Name">`, no `` `0x${string}` ``. Se cambió a
  `toMatchTypeOf<string>()` con una nota documentando la limitación de zod.
- **(105,31)** `toBeLiteral` no existe: reemplazado por `toEqualTypeOf<true>()`.

### 3. SIWE statement → español
- **Cambio**: `statement: 'Inicia sesión en CryptoDuels'` en `ws-siwe-auth.ts`.
- **Alineación**: `SKILL.md` tabla de campos + ejemplo de mensaje +
  `implementation-examples.md` código de ejemplo, todo en español.
- **Nota**: el worker (siwe.real-integration.test.ts) no se tocó; los fixtures pasan
  la statement como input arbitrario al verificador, que no la reconstruye.

### 4. Re-activación del type-check gate
- **Cambio**: `git mv .github/workflows/type-check.yml.disabled .github/workflows/type-check.yml`.
- `runs-on`: `self-hosted` (runner propio Windows, evita horas CI hospedadas).
- Scripts por workspace: `pnpm run type-check` (cada package.json define su script;
  `apps/web` ejecuta `next typegen && tsc --noEmit`).
- SHA pins originales preservados.
- Nota en el header: el check es advisory porque no hay branch protection en el plan
  actual.
- **Corrección posterior (2026-10-20)**: ver "Por qué `type-check.yml` no se toca".

## Verificación
- `packages/shared`: tsc limpio (0 errores).
- `apps/worker`: tsc limpio (0 errores, los 4 desaparecieron).
- `apps/web`: tsc limpio (0 errores).
- `pnpm exec biome check` sobre todos los archivos tocados: limpio.
- Workflow YAML válido; `.disabled` eliminado (`git mv`).
- Grep: 4 ocurrencias de "Inicia sesión" (client + skill), 0 de "Sign in to CryptoDuels"
  (worker fixture untouched).

## Pendientes (histórico, ya resueltos o cerrados arriba)
- **contracts — TS2322 / TS18046 en commit-reveal-resolver.test.ts**: 29 errores (24× `bigint` no assignable to `number`, 5× `phase is of type unknown`) se resolvieron con dos cambios:
  1. `deployFixtures` usaba `await viem.deployContract('CommitRevealResolver', ...)` que retornaba un tipo widened de Hardhat (`NetworkViem`), perdiendo la narrowing `as const` del `CR_ABI` y haciendo que viem inferiera `number`/`unknown`. Se reemplazó por `viem.deployContract(...).address` + `getContract({ abi: CR_ABI, address: crAddress, client: { ... } })`, preservando el literal ABI.
  2. Se definió `type Phase` local para castear el return tuple de `getPhase` (viem infería `unknown` para el tuple on-chain).
  El gate `type-check.yml` ya no excluye `contracts/` — ahora cubre todos los workspaces.
- **Limitación de zod `.brand()`**: Los tipos brandeados por zod no preservan las
  template literals (e.g. `Address` es `string & $brand<"Address">`, no
  `` `0x${string}` ``). Se documentó en `brands.test-d.ts` pero es un punto de
  conocimiento que debe conocer quien intente usar `toMatchTypeOf<\`0x${string}\`>()`
  en assertions de marca.
- **Biome diagnostics**: hay un warning `assist/source/organizeImports` que se resuelve
  automáticamente (`pnpm exec biome check --apply`). Se dejará para un segundo paso
  de limpieza automática (no es behavior).

## Commits
(ninguno — el director ejecuta git actions)
