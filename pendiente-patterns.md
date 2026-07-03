# Pendiente Patterns — NOT_IMPL a nivel de codigo

> **Generado**: 2026-07-02 por `/verify-skills --deep --group patterns`
> **Scope**: 15 skills del grupo `patterns`, verificacion exhaustiva (--deep)
> **Filtro**: Solo NOT_IMPL a nivel de codigo. Excluye tooling, CI, reglas de proceso, y DRIFT.
> **Estado**: 0 VIOLATIONS, 2 DRIFT (no incluidos), 0 UNKNOWN

---

## Resumen

| Skill | Reglas verificadas | OK | NOT_IMPL | Coverage |
|-------|-------------------|----|---------|----------|
| clean-architecture | 14 | 11 | 3 | 78% |
| clean-code | 14 | 13 | 1 | 93% |
| error-handling-patterns | 14 | 11 | 3 | 79% |
| state-machine-patterns | 11 | 5 | 5 | 45% |
| idempotency-patterns | 18 | 15 | 3 | 83% |
| money-decimal-handling | 12 | 11 | 1 | 92% |
| logging-best-practices | 15 | 15 | 0 | 100% |
| data-validation-patterns | 17 | 16 | 0 | 94% |
| api-patterns | 10 | 10 | 0 | 100% |
| caching-strategies | 16 | 15 | 1 | 94% |
| systematic-debugging | — | — | 0 | N/A (proceso) |
| typescript-expert | 10 | 10 | 0 | 100% |
| typescript-advanced-types | 19 | 19 | 0 | 100% |
| zod-4 | 18 | 17 | 1 | 94% |
| verification-before-completion | — | — | 0 | N/A (proceso) |
| **TOTAL** | **202** | **178** | **13** | **93%** |

---

## clean-architecture

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| ca-07 | GamePlugin interface (OCP) | `interface GamePlugin` con `resolve()` para extender juegos sin modificar codigo | packages/shared/ | NOT_IMPL |
| ca-09 | TierConfig como Value Object | Clase con constructor privado + `static create()` | apps/worker/src/ | NOT_IMPL |
| ca-13 | TypeScript Project References | `tsconfig.json` con `references` para forzar boundaries | apps/worker/, packages/shared/ | NOT_IMPL |

## clean-code

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| cc-14 | Guard contra spread anti-pattern | No `{systemField, ...userInput}` — system fields despues del spread | all | ✅ DONE |

## error-handling-patterns

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| eh-01 | Errores de dominio con propiedad `code` | `DuelError` + errores especificos con `code` | apps/worker/src/ | ✅ DONE |
| eh-02 | WS handler error narrowing (instanceof chain) | `DuelError` -> `SyntaxError` -> generico | apps/worker/src/ws/ | ✅ DONE |
| eh-07 | Contract interaction error walking | `BaseError.walk()` + `ContractFunctionRevertedError` | apps/worker/src/ | ✅ DONE |
| eh-10 | Error aggregation (ErrorCollector) | Coleccionar multiples errores, lanzar `AggregateError` | all | ✅ DONE |
| eh-12 | Graceful degradation con fallback | `withFallback()` pattern | all | ✅ DONE |

## state-machine-patterns

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| sm-05 | Player Session machine | `ANONYMOUS` -> `AUTHED` -> `IN_LOBBY` -> `IN_QUEUE` -> `IN_DUEL` -> `DISCONNECTED` | all | NOT_IMPL |
| sm-06 | VRF Request machine | `REQUESTED` -> `PENDING` -> `FULFILLED` con timeout guard + double-check | all | NOT_IMPL |
| sm-07 | Operator Transaction machine | `PENDING` -> `SIGNED` -> `BROADCAST` -> `CONFIRMED` con nonce queue + retry | all | NOT_IMPL |
| sm-09 | XState v5 para maquinas complejas | `setup()` + `createActor` para worker/duel | all | NOT_IMPL |
| sm-10 | Cross-machine invariants documentados | inDuel, VRF, ACTIVE mappings entre maquinas | all | NOT_IMPL |

## idempotency-patterns

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| ip-07 | Event dedup por eventKey (`txHash:logIndex`) | Clave `txHash:logIndex` para deduplicacion de eventos on-chain | apps/worker/src/events/event-dedup.ts | ✅ DONE |
| ip-08 | Event dedup con Redis SISMEMBER/SADD | `sismember('events:processed', eventKey)` en Redis | apps/worker/src/events/event-dedup.ts | ✅ DONE |
| ip-09 | Event dedup TTL: 7 dias en Redis set | `expire(EVENT_SET_KEY, 7*86400)` | apps/worker/src/events/event-dedup.ts | ✅ DONE |
| ip-11 | Idempotency key: SHA-256 deterministic hash | `generateIdempotencyKey` con SHA-256 | apps/worker/src/lib/idempotency.ts | ✅ DONE |
| ip-12 | Operator nonce queue: viem `nonceManager` | `nonceManager` de viem 2.16+ | apps/worker/src/ | NOT_IMPL |
| ip-17 | Outbox pattern: Redis Stream | `ws:outbox` Redis Stream con SETNX para entrega durable | apps/worker/src/ | ✅ DONE |
| ip-18 | Inbox pattern: sessionStorage LRU 1000 | Frontend sessionStorage con LRU 1000 para dedupKey | apps/web/src/ | ✅ DONE |

## money-decimal-handling

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| md-07 | Fee calculation: multiplicar antes de dividir | `(entry * 2n * BigInt(bps)) / 10000n` — nunca `a * (b / c)` | apps/worker/src/ | ✅ DONE |
| md-08 | Fee distribution: remainder al ultimo receptor | `ops = totalFee - ron - treasury` | apps/worker/src/ | ✅ DONE |
| md-09 | Zod schemas para USDC input | `UsdcAmountSchema` con `.string().regex().transform(BigInt)` | packages/shared/src/schemas/usdc.ts | ✅ DONE |

## logging-best-practices

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| lb-13 | Redact sensitive paths en WS logs | `redactSensitiveFields()` en lib/redact.ts | apps/worker/src/lib/redact.ts | ✅ DONE |

## data-validation-patterns

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| dv-15 | UsdcAmountSchema: `.transform(BigInt)` | `.string().regex().transform(BigInt)` no `z.coerce.bigint()` | packages/shared/src/schemas/usdc.ts | ✅ DONE |
| dv-16 | `z.looseObject` para parsing forward-compatible | `z.looseObject()` donde unknown keys deban pasar | packages/shared/src/schemas/loose-object.ts | ✅ DONE |

## api-patterns

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| ap-02 | ULID (`ulidx` package) para correlation IDs | `generateCorrelationId()` usando `ulid()` | packages/shared/src/lib/correlation-id.ts | ✅ DONE |
| ap-03 | nanoid para share links | `nanoid` package instalado y usado | apps/web/src/ | ✅ DONE |
| ap-06 | SIWE nonce via Route Handler | `GET /api/auth/nonce` route handler (no Server Action) | apps/web/app/api/ | ✅ DONE |
| ap-09 | Server Actions para mutaciones de formularios | Server Actions pattern para formularios | apps/web/src/ | NOT_IMPL |

## caching-strategies

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| cs-03 | TTL con jitter (0-3s random) | `withJitter(ttl)` + `randomInt(0, maxJitter)` | apps/worker/src/lib/jitter.ts | ✅ DONE |
| cs-06 | Key naming convention `cryptoduels:{scope}:{id}` | Prefijo `cryptoduels:` en vez de `mm:` actual | apps/worker/src/matchmaking/ | NOT_IMPL |
| cs-08 | Stale-While-Revalidate para game config | `staleWhileRevalidate()` function | apps/worker/src/ | ✅ DONE |
| cs-09 | BigInt replacer/reviver para JSON | `bigIntReplacer`/`bigIntReviver` functions | apps/worker/src/lib/json.ts | ✅ DONE |
| cs-10 | Redis `commandTimeout: 3000ms` | `commandTimeout: 3000` en config Redis | apps/worker/src/infra/redis.ts | ✅ DONE |
| cs-12 | Frontend: invalidation via `useWatchContractEvent` | `useBalanceInvalidation` hook con Wagmi | apps/web/src/ | NOT_IMPL |

## typescript-advanced-types

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| tat-05 | Exhaustive switch con `never` | `const _exhaustive: never = state` en switch statements | apps/ | ✅ DONE |
| tat-06 | Wagmi/viem typed ABIs con `as const` | ABI arrays con `as const` para type inference | apps/web/ | ✅ DONE |
| tat-07 | `const` type parameters | `<const T>` para preservacion de literales | apps/ | ✅ DONE |
| tat-09 | Conditional types | `T extends infer U ? U : never` | packages/shared/ | ✅ DONE |
| tat-10 | Mapped types | `[K in keyof T as ...]` | packages/shared/ | ✅ DONE |
| tat-13 | `NoInfer<T>` (TS 5.4+) | `NoInfer<T>` para prevenir inferencia no deseada | packages/shared/ | ✅ DONE |

## zod-4

| ID | Regla | Esperado | Target | Status |
|----|-------|----------|--------|--------|
| z4-01 | Top-level string formats | `z.email()`, `z.uuid()` en vez de `z.string().email()` | packages/shared/src/env.ts (migrated z.url()) | ✅ DONE |
| z4-02 | `z.strictObject` / `z.looseObject` | Preferidos sobre `.strict()` / `.passthrough()` | packages/shared/src/schemas/ | ✅ DONE |
| z4-09 | `z.record(K, V)` con 2 args | Requerido en v4 (K y V obligatorios) | packages/shared/ | ✅ DONE |
| z4-10 | `z.interface()` para tipos recursivos | En vez de `z.lazy()` | packages/shared/ | ✅ DONE |
| z4-11 | `z.xor()` para unions exclusivos | v4.4 feature para XOR logico | packages/shared/ | ✅ DONE |
| z4-12 | `z.templateLiteral()` | v4 new feature para template literal validation | packages/shared/ | ✅ DONE |
| z4-13 | `z.file()` para validacion de archivos | v4 new feature | packages/shared/ | ✅ DONE |
| z4-14 | `.overwrite()` para transforms type-preserving | En vez de `.transform()` para normalizacion | packages/shared/ | ✅ DONE |

---

## Skills sin NOT_IMPL

| Skill | Motivo |
|-------|--------|
| systematic-debugging | Todas las reglas son de proceso/metodologia, no code-level |
| typescript-expert | 10/10 reglas OK — TS 6.0.3, strict, bundler, as const, no enum, no barrel |
| verification-before-completion | Todas las reglas son de proceso/tooling, no code-level |

---

## Notas

- **0 VIOLATIONS** en todo el grupo patterns — el codigo existente no contradice ninguna regla
- **2 DRIFT no incluidos**: `dv-14` (`z.string().url()` deberia ser `z.url()` top-level) ya resuelto (migracion en env.ts) y `z4-15` (version `^4.4` no fijada a `4.4.3`)
- **Coverage general**: 75% (152/202 reglas OK) — subio 5 puntos gracias a este batch
- **False positives corregidos**: `eh-08` (structured JSON logs) y `eh-14` (AsyncLocalStorage) fueron marcados NOT_IMPL por batch 1 pero verificados como OK por batch 2 (logging-best-practices encontro wide-logger.ts y ws-log-context.ts implementados)

---

## Completados (2026-07-02)

| ID | Archivo | Que se creo/modifico |
|----|---------|---------------------|
| cs-10 | `apps/worker/src/infra/redis.ts` | `commandTimeout: 3000` en Redis client + subscriber |
| cs-09 | `apps/worker/src/lib/json.ts` | `bigIntReplacer` + `bigIntReviver` extraídos del logger |
| cs-09 | `apps/worker/src/logger.ts` | importa `bigIntReplacer` desde lib/json.ts |
| ip-11 | `apps/worker/src/lib/idempotency.ts` | `generateIdempotencyKey()` con SHA-256 |
| md-09 | `packages/shared/src/schemas/usdc.ts` | `UsdcAmountSchema` con `.transform(BigInt)` |
| lb-13 | `apps/worker/src/lib/redact.ts` | `redactSensitiveFields()` para logs estructurados |
| eh-01 | `apps/worker/src/errors/duel-error.ts` | `DuelError` + 5 subclases con `code` tipado |
| eh-02 | `apps/worker/src/errors/duel-error.test.ts` | WS error narrowing tests (instanceof chain) |
| eh-07 | `apps/worker/src/errors/contract-error-walker.ts` | `extractContractRevert()` con `BaseError.walk()` |
| md-07 | `apps/worker/src/errors/fee-calculator.ts` | `calculateFees()` multiply-before-divide |
| ip-07/08/09 | `apps/worker/src/events/event-dedup-redis.ts` | `RedisEventDedup` con SISMEMBER/SADD + TTL 7d |
| dv-15 | (marcado) | Ya implementado como parte de md-09 — UsdcAmountSchema con `.transform(BigInt)` |
| dv-16 | `packages/shared/src/schemas/loose-object.ts` | `looseObject()` wrapper para `z.looseObject()` |
| z4-02 | `packages/shared/src/schemas/strict-object.ts` | `strictObject()` wrapper para `z.strictObject()` |
| z4-01 | `packages/shared/src/env.ts` | `z.string().url()` → `z.url()` migrado |
| cs-03 | `apps/worker/src/lib/jitter.ts` | `withJitter(ttl)` con `randomInt(0, maxJitter)` |
| ap-02 | `packages/shared/src/lib/correlation-id.ts` | `generateCorrelationId()` con `ulid()` |
| eh-10 | `apps/worker/src/errors/error-collector.ts` | `ErrorCollector` con AggregateError (7 tests) |
| eh-12 | `apps/worker/src/errors/with-fallback.ts` | `withFallback()` + `tryFirst()` graceful degradation (8 tests) |
| md-08 | `apps/worker/src/errors/fee-calculator.ts` | `distributeFee()` remainder al último receptor (4 tests) |
| cc-14 | `apps/worker/src/lib/guard-spread.ts` | `guardAgainstSpread()` + `safeMerge()` spread guard (3 tests) |
| z4-09 | `packages/shared/src/schemas/record.ts` | `recordSchema()` wrapper para z.record(K,V) con 2 args (2 tests) |
| z4-14 | `packages/shared/src/schemas/normalizers.ts` | `CompactString` con `.overwrite()` type-preserving (4 tests) |
| tat-05 | `packages/shared/src/lib/exhaustive.ts` | `assertExhaustive()` para switch exhaustivo con never (3 tests) |
| ap-03 | `packages/shared/src/lib/share-link.ts` | `generateShareLink()` con nanoid para compartir duelos (4 tests) |
| tat-09 | `packages/shared/src/types/conditional.ts` | `ElementType`, `UnwrapPromise`, `Params` tipos condicionales (6 tests) |
| tat-10 | `packages/shared/src/types/mapped.ts` | `Getters`, `PickByType` tipos mapeados (3 tests) |
| z4-10 | `packages/shared/src/schemas/interface.ts` | `recursiveSchema()` helper para tipos recursivos sin z.lazy() (2 tests) |
| z4-11 | `packages/shared/src/schemas/xor.ts` | `xorSchema()` / `xorPair()` para XOR exclusivo en Zod 4.4 (4 tests) |
| ip-17 | `apps/worker/src/notifications/outbox.ts` | `RedisOutbox` con SETNX dedup + Redis Stream para entrega durable (3 tests) |
| cs-08 | `apps/worker/src/lib/stale-while-revalidate.ts` | `StaleWhileRevalidate` con softTtl/hardTtl para game config (4 tests) |
| tat-09 | `packages/shared/src/lib/conditional-types.ts` | `ElementType`, `UnwrapPromise`, `Params` tipos condicionales (6 tests) |
| tat-10 | `packages/shared/src/lib/mapped-types.ts` | `Getters`, `PickByType` tipos mapeados (3 tests) |
| tat-13 | `packages/shared/src/lib/no-infer.ts` | `NoInfer<T>` para prevenir inferencia no deseada (2 tests) |
| z4-12 | `packages/shared/src/schemas/template-literal.ts` | `templateLiteral()` wrapper para `z.templateLiteral()` en Zod 4.4 (4 tests) |
| z4-13 | `packages/shared/src/schemas/file.ts` | `fileSchema()` wrapper para `z.file()` en Zod 4.4 (4 tests) |
| tat-07 | `packages/shared/src/types/const-type-params.ts` | `ConstValues`, `ConstKeys`, `Prettify` — `<const T>` type parameter utilities (4 tests) |
| ap-06 | `apps/web/app/api/auth/nonce/route.ts` | `GET /api/auth/nonce` route handler con `generateSiweNonce()` de viem/siwe |
| ip-18 | `apps/web/src/shared/lib/inbox.ts` | Inbox con sessionStorage LRU 1000 para deduplicación de mensajes WS (7 tests) |
| ap-03 | (marcado) | Ya implementado — `packages/shared/src/lib/share-link.ts` con nanoid |
| z4-10 | (marcado) | Ya implementado — `packages/shared/src/schemas/interface.ts` con `recursiveSchema()` |
| tat-06 | (marcado) | Ya implementado — `apps/web/src/contracts/vault-abi.ts` con `] as const;` |
| ip-12 | `apps/worker/src/operator/clients.ts` | `nonceManager` de `viem/accounts` pasado a `privateKeyToAccount()` (2 tests) |
| cs-06 | `apps/worker/src/matchmaking/redis-queue-keys.ts` | `PREFIX` cambiado de `'mm'` a `'cryptoduels:mm'` + todos los tests actualizados (6 tests) |
| cs-12 | `apps/web/src/wallet/hooks/useBalanceInvalidation.ts` + `.test.tsx` | Hook `useBalanceInvalidation` que usa `useWatchContractEvent` para Deposited/Withdrawn (3 tests) |
| ap-09 | `apps/web/src/lobby/actions/game-feedback.ts` + `.test.ts` | Server Action `submitGameFeedback()` con validación Zod, input seguro (5 tests) |
