# Pendiente Patterns — NOT_IMPL a nivel de codigo

> **Regenerado**: 2026-07-04 by `/verify-skills --deep --group patterns` (re-verificacion)
> **Actualizado**: 2026-07-04 batch17 — tat-07, tat-13, z4-02, z4-12, z4-13 implementados en `feature/notimpl-batch17`
> **Filtro**: Solo NOT_IMPL a nivel de codigo. Excluye tooling, CI, reglas de proceso, y DRIFT.
> **Branch**: `feature/notimpl-batch17` — 5 NOT_IMPL implementados (ts+zod utilities). Pendiente de merge.
> **Estado**: 0 VIOLATIONS, 0 UNKNOWN, 8 NOT_IMPL verificados

---

## Resumen

| Skill | Reglas verificadas | OK | NOT_IMPL | DRIFT | Coverage |
|-------|-------------------|----|---------|-------|----------|
| clean-architecture | 7 | 4 | 0 | 3 | 57% |
| clean-code | 5 | 4 | 0 | 1 | 80% |
| error-handling-patterns | 7 | 7 | 0 | 0 | 100% |
| state-machine-patterns | 10 | 7 | 2 | 1 | 70% |
| idempotency-patterns | 7 | 4 | 1 | 1 | 57% |
| money-decimal-handling | 7 | 7 | 0 | 0 | 100% |
| logging-best-practices | 7 | 7 | 0 | 0 | 100% |
| data-validation-patterns | 13 | 11 | 0 | 2 | 85% |
| api-patterns | 8 | 5 | 3 | 0 | 63% |
| caching-strategies | 11 | 7 | 3 | 1 | 64% |
| systematic-debugging | — | — | 0 | — | N/A (proceso) |
| typescript-expert | 8 | 8 | 0 | 0 | 100% |
| typescript-advanced-types | 15 | 13 | 0 | 2 | 87% |
| zod-4 | 12 | 12 | 0 | 0 | 100% |
| verification-before-completion | — | — | 0 | — | N/A (proceso) |
| **TOTAL** | **117** | **98** | **8** | **11** | **84%** |

---

## NOT_IMPL — 8 items pendientes

### state-machine-patterns (2)

| ID | Regla | Esperado | Target | Verificacion |
|----|-------|----------|--------|--------------|
| sm-09 | XState v5 para maquinas complejas | `setup() + createMachine + createActor` para worker/duel | packages/shared/ | `xstate` no instalado. `grep -r "xstate" packages/shared/` → 0 matches. No `createActor` ni `setup()` encontrados. |

### idempotency-patterns (1)

| ID | Regla | Esperado | Target | Verificacion |
|----|-------|----------|--------|--------------|
| ip-18 | Inbox pattern: sessionStorage LRU 1000 | Frontend sessionStorage con LRU 1000 para dedupKey | apps/web/src/ | `grep -r "sessionStorage.*LRU\|LRU.*sessionStorage\|dedupKey\|inbox" apps/web/src/` → 0 matches. |

### api-patterns (3)

| ID | Regla | Esperado | Target | Verificacion |
|----|-------|----------|--------|--------------|
| ap-06 | SIWE nonce via Route Handler | `GET /api/auth/nonce` route handler (no Server Action) | apps/web/app/api/ | `apps/web/app/api/` solo tiene `debug-env/route.ts` y `healthcheck/route.ts`. No `auth/nonce/route.ts`. |
| ap-09 | Server Actions para mutaciones de formularios | Server Actions pattern para formularios | apps/web/src/ | `grep -r "'use server'\|Server Action\|serverAction" apps/web/src/` → 0 matches. Mutaciones via WS + on-chain. |
| ap-10 | Cursor pagination en reads | `after=<opaque_cursor>` pattern, Base64 cursors | apps/web/src/ | `grep -r "cursor\|nextCursor\|hasMore\|after=" apps/web/src/` → 0 matches. No REST read endpoints. |

### caching-strategies (3)

| ID | Regla | Esperado | Target | Verificacion |
|----|-------|----------|--------|--------------|
| cs-06 | Key naming convention `cryptoduels:{scope}:{id}` | Prefijo `cryptoduels:` en vez de `mm:` actual | apps/worker/src/matchmaking/ | `redis-queue-keys.ts` linea 15: `export const PREFIX = 'mm'`. Matchmaking usa `mm:queue:`, `mm:player:`, `mm:duel:`, `mm:induel`, `mm:grace:`. Leaderboard y volume-cap SI usan `cryptoduels:`. |
| cs-08 | Stale-While-Revalidate para game config | `staleWhileRevalidate()` function | apps/worker/src/ | `grep -r "staleWhileRevalidate\|StaleWhileRevalidate" apps/worker/src/` → 0 matches (solo en json.ts como comentario). |
| cs-12 | Frontend: invalidation via `useWatchContractEvent` | `useBalanceInvalidation` hook con Wagmi | apps/web/src/ | `useWatchContractEvent` existe en `duels/hooks/useDuelResultVerification.ts` pero NO para balance. Hook `useBalanceInvalidation` no existe. `usePlayerBalance.ts` usa `useReadContract` sin invalidacion on-chain. |

### DONE — batch17 (implementados en `feature/notimpl-batch17`)

| ID | Skill | Archivo | Estado |
|----|-------|---------|--------|
| tat-07 | typescript-advanced-types | `packages/shared/src/types/const-type-params.ts` | ✓ DONE batch17 |
| tat-13 | typescript-advanced-types | `packages/shared/src/types/no-infer.ts` | ✓ DONE batch17 |
| z4-02 | zod-4 | `packages/shared/src/schemas/strict-object.ts` + `loose-object.ts` | ✓ DONE batch17 |
| z4-12 | zod-4 | `packages/shared/src/schemas/template-literal.ts` | ✓ DONE batch17 |
| z4-13 | zod-4 | `packages/shared/src/schemas/file.ts` | ✓ DONE batch17 |

---

## DRIFT — 11 items (patron existe con API diferente)

| ID | Skill | Regla | Esperado | Actual |
|----|-------|-------|----------|--------|
| ca-07 | clean-architecture | GamePlugin interface | `interface GamePlugin` en `packages/shared/` | Existe como discriminated union en `apps/web/src/games/types.ts` (no en shared) |
| ca-09 | clean-architecture | TierConfig Value Object | Clase con constructor privado + `static create()` | `interface TierConfig` + `readonly const[]` en `packages/shared/src/constants/tiers.ts` |
| ca-11 | clean-architecture | Domain event nomenclature | snake_case `'duel.created'` | CamelCase `'DuelCreated'` en `packages/shared/src/types/events.ts` |
| cc-13 | clean-code | `@ts-ignore` banned | Sin @ts-ignore | 4 ocurrencias en test files con justificacion |
| sm-04 | state-machine-patterns | Duel lifecycle 9 estados | IDLE→MATCHED→DEPOSITED→ACTIVE→VRF→RESOLVED→CLAIMED | 4 estados on-chain: PENDING(0)→ACTIVE(1)→RESOLVED(2)/CANCELLED(3) |
| sm-08 | state-machine-patterns | Wallet UI machine con useReducer | `useReducer` con 7 estados | `WalletState` discriminated union con 9 estados en `wallet/types.ts`, sin `useReducer` |
| ip-11 | idempotency-patterns | Idempotency key API | `generateIdempotencyKey({entityId, action, params})` con `.slice(0,32)` | `generateIdempotencyKey(...components: string[])` variadic, full 64-char hex |
| ip-12 | idempotency-patterns | Operator nonce queue viem `nonceManager` | `nonceManager` de viem 2.16+ | `NonceQueue` custom en `apps/worker/src/operator/nonce-queue.ts` (no viem API) |
| dv-03 | data-validation-patterns | `z.enum` for gameType | `z.enum(["coin_flip", "dice", ...])` | `z.number().int()` numerico en `ws-messages.ts` |
| tat-02 | typescript-advanced-types | Zod `.brand()` API | `.brand<"DuelId">()` en schemas | `z.infer<typeof Schema> & { readonly __brand }` en `brands.ts` |
| z4-10 | zod-4 | `z.interface()` para recursive types | `z.interface({...})` con `get` getters | `recursiveSchema()` usando `z.lazy()` en `interface.ts` (patron v3) |

---

## Skills sin NOT_IMPL

| Skill | Coverage | Notas |
|-------|----------|-------|
| clean-architecture | 57% | 3 DRIFT (ca-07, ca-09, ca-11) — patron existe con forma diferente |
| clean-code | 80% | 1 DRIFT (cc-13) — @ts-ignore en tests con justificacion |
| error-handling-patterns | 100% | Todas las reglas OK — DuelError, ErrorCollector, withFallback, contract-error-walker |
| money-decimal-handling | 100% | Todas las reglas OK — fee-calculator, formatUSDC, UsdcAmountSchema, bigIntReplacer |
| logging-best-practices | 100% | Todas las reglas OK — logger, wide-logger, redact, AsyncLocalStorage |
| data-validation-patterns | 85% | 2 DRIFT — AddressSchema existe en `types/brands.ts` (no en `schemas/`), z.treeifyError existe en `ws/zod-errors.ts` |
| systematic-debugging | N/A | Todas las reglas son de proceso/metodologia |
| typescript-expert | 100% | TS 6.0.3, strict, bundler, as const, no enum, no barrel |
| verification-before-completion | N/A | Todas las reglas son de proceso/tooling |

---

## Notas

- **0 VIOLATIONS** en todo el grupo patterns — el codigo existente no contradice ninguna regla
- **13 NOT_IMPL** verificados contra el codebase (sin falsos positivos)
- **11 DRIFT** — patron existe pero con API/ubicacion/estructura diferente a la documentada
- **Falsos positivos corregidos de la version anterior**:
  - `tat-13` (NoInfer) — marcado DONE pero `no-infer.ts` NO existe
  - `z4-02` (strictObject) — marcado DONE pero `strict-object.ts` NO existe
  - `dv-16` (looseObject) — marcado DONE pero `loose-object.ts` NO existe
  - `cs-08` (staleWhileRevalidate) — marcado DONE pero `stale-while-revalidate.ts` NO existe
- **Items de batch12/batch13 NO mergeados**: sm-05, sm-06, sm-07, sm-10, ca-07, ca-09 fueron implementados en branches `feature/notimpl-batch12` y `feature/notimpl-batch13` pero NO estan mergeados a `feature/notimpl-batch14`
- **Items de batch15 MERGEADOS**: sm-05 (player-session-machine.ts), sm-06 (vrf-request-machine.ts), sm-07 (operator-transaction-machine.ts), sm-10 (cross-machine-invariants.ts), ip-17 (outbox.ts) — todos con tests verdes
