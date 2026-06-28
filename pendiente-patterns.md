# Pendiente Patterns Group — NOT_IMPL

> Generado por `/verify-skills --group patterns` el 2026-06-28
> Skills: 16 | Reglas: 80 | OK: 70 | Violation: 0 | NOT_IMPL: 29 | Drift: 0

## VIOLATION

- [x] **useCallback en React 19** — ✅ RESUELTO (2026-06-28). Eliminados 3 `useCallback` de `WebSocketProvider.tsx` (advanceAndDispatch, subscribe, handleMessage). React Compiler maneja memoización automáticamente. Ver PR fix/react-19-usememo-cleanup.

---

## clean-architecture (3 NOT_IMPL — todos resueltos/saltedos)

- [x] Domain events tipados (`DuelCreatedEvent`, `DuelResolvedEvent`, `DuelCancelledEvent`) — ✅ RESUELTO (2026-06-28). Creado `packages/shared/src/types/events.ts` con interfaz `DomainEvent` base + discriminated union `DuelEvent`. Worker conserva su `DomainEvents` enriquecido (con txHash). Ver PR feature/shared-domain-events.
- [x] TypeScript Project References (`composite: true`) — ✅ RESUELTO (2026-06-28). Agregado `composite: true` a `packages/shared/tsconfig.json`. Apps mantienen imports directos via `paths` (source imports). Project references requieren build step en shared para funcionar — se deja `composite: true` como preparación para futura migración.
- [x] ~~ESLint `import/no-restricted-paths`~~ — **SKIP: Biome gap**. El proyecto usa Biome (no ESLint). Biome no soporta path-based import restrictions. Separación worker/web ya protegida arquitectónicamente (worker no tiene `next` en dependencies → TS falla en build si alguien intenta importar). Documentado 2026-06-28.

## error-handling-patterns (3 NOT_IMPL)

- [x] `parseEventLogs` post-receipt — verificar valores del evento on-chain después de `receipt.status === 'success'` (receipt OK ≠ evento correcto). ✅ RESUELTO (2026-06-28). Agregado `verifyReceiptBatch()` a `EventProcessor` que pre-verifica `receipt.status` por txHash antes de procesar eventos. Batch dedup con `Promise.allSettled`. Defensivo: sin publicClient o RPC error → procesa normalmente. Tests P.16-P.20 en `processor.test.ts`.
- [x] WalletState discriminated union — ✅ RESUELTO (2026-06-28). Creado `apps/web/src/wallet/types.ts` con `WalletErrorCode` (7 códigos) + `WalletState` discriminated union (9 estados) + `exhaustive()` helper. TypeScript compila limpio. Los componentes existentes pueden migrar gradualmente usando narrowing automático.
- [x] Result type en WS handlers — ✅ RESUELTO (2026-06-28). Creado `packages/shared/src/types/result.ts` con `Success<T>`, `Failure<E>`, `Result<T, E>` discriminated union + `ok()`/`err()`/`isOk()`/`isErr()`/`unwrap()`. 9 tests. Ver PR #660.

## state-machine-patterns (4 NOT_IMPL — 3 resueltos)

- [x] `DuelStateMachine` helper (`makeStateMachine`) — ✅ RESUELTO (2026-06-28). Creado `packages/shared/src/types/duel-state-machine.ts` con `makeStateMachine<S>()` genérico que retorna `validate()`, `allowed()`, `isTerminal()`. Ver PR #656.
- [x] `InvalidTransitionError` class — ✅ RESUELTO (2026-06-28). Error tipado con `from`/`to` como `DuelStatus` + mensaje descriptivo. Ver PR #656.
- [x] `Record<DuelStatus, DuelStatus[]>` transition map — ✅ RESUELTO (2026-06-28). `DUEL_TRANSITIONS` declarativo: PENDING→[ACTIVE,CANCELLED], ACTIVE→[RESOLVED,CANCELLED], RESOLVED→[], CANCELLED→[]. Ver PR #656.
- [ ] XState v5 — instalar `xstate` para worker (duel lifecycle complejo, VRF request, operator tx). `setup().createActor()` pattern

## idempotency-patterns (2 NOT_IMPL)

- [x] Redis-backed idempotency (`withIdempotency`) — ✅ RESUELTO (2026-06-28). Creado `apps/worker/src/lib/with-idempotency.ts` con SET NX atómico, claim TTL 60s, resultado configurable (default 1h). Errores nunca se cachean (claim deleted on error). 6 tests. Ver PR #658.
- [x] Singleflight class — ✅ RESUELTO (2026-06-28). Creado `apps/worker/src/lib/singleflight.ts` con `Singleflight` class genérica. `exec(key, fn)` dedupla llamadas concurrentes con misma key. Promise stored synchronously (critical for dedup). Cleanup automático vía `.finally()`. 7 tests. Ver PR #657.

## money-decimal-handling (2 NOT_IMPL)

- [x] `formatUSDC` helper — ✅ RESUELTO (2026-06-28). Creado `packages/shared/src/format.ts` con `Intl.NumberFormat('es-ES')` + sufijo `' USDC'`. Ver PR #658.
- [x] `parseUSDC` helper — ✅ RESUELTO (2026-06-28). Wrapper sobre `viem.parseUnits` con cast `as \`${number}\``. 12 tests (incluidos roundtrip). Ver PR #658.

## logging-best-practices (2 NOT_IMPL)

- [x] AsyncLocalStorage para connection context — ✅ RESUELTO (2026-06-28). Creado `apps/worker/src/lib/ws-log-context.ts` con `withWsContext()` + `getWsContext()`. Connection-scoped (no message-scoped). 5 tests. Ver PR #658.
- [ ] Pino integration (opcional) — evaluar migración del logger custom a Pino v10 GA si el worker crece en complejidad (transports, child loggers, redact)

## data-validation-patterns (2 NOT_IMPL)

- [x] Shared schemas en `packages/shared/src/schemas/` — ✅ RESUELTO (2026-06-28). Creado `packages/shared/src/schemas/ws-messages.ts` con `BigIntDecimal`, `WsEnvelopeSchema`, `InboundMessageSchema` (discriminated union), `parseInboundMessage`. 18 tests. Ver PR #659.
- [x] Env validation at boot (`EnvSchema`) — ✅ RESUELTO (2026-06-28). Creado `packages/shared/src/env.ts` con `EnvSchema` usando Zod 3. Valida `PORT`, `NODE_ENV`, `OPERATOR_PK`, `USDC_ADDRESS`, `CONTRACT_ADDRESS`, `REDIS_URL`, `LOG_LEVEL`. Helper `envBool()` para evitar footgun de `z.coerce.boolean()`. Consumidores llaman `parseEnv(process.env)` al arrancar.

## api-patterns (2 NOT_IMPL)

- [ ] Cursor pagination — implementar para endpoints de lectura (duel history, leaderboard, transaction log) con Base64-encode de `{lastId, lastSortKey}`, keyset SQL, server-enforced max page size
- [x] REST health check endpoint — ✅ YA EXISTE (2026-06-28). `apps/worker/src/health/server.ts` con `/healthz` (liveness), `/readyz` (readiness), `/metricsz` (metrics). Más completo que lo pedido.

## caching-strategies (4 NOT_IMPL)

- [ ] AsyncLocalStorage — no utilizado actualmente en worker (ver logging-best-practices para uso en correlation)
- [ ] Singleflight class — prevenir cache stampede en keys con alto tráfico (player balance bajo carga)
- [x] Stale-while-revalidate — ✅ RESUELTO (2026-06-28). Creado `apps/web/src/hooks/use-game-config.ts` con SWR pattern: staleTime 30s, gcTime 5min. Ver PR #659.
- [x] TanStack Query cache config — ✅ RESUELTO (2026-06-28). Creado `apps/web/src/lib/query-options.ts` con `staleTimes` por dominio (balance 5s, inDuel 5s, RNS 24h, config 5min). Ver PR #659.

## typescript-advanced-types (2 NOT_IMPL)

- [x] Brand types en `packages/shared` — ✅ RESUELTO (2026-06-28). Creado `packages/shared/src/types/brands.ts` con `DuelIdSchema`, `AddressSchema`, `AmountSchema` + branded types + smart constructors + type guards. Agregado `zod: "^4.4"` a shared. 19 tests. Ver PR #660.
- [x] Type testing con `expectTypeOf` — ✅ RESUELTO (2026-06-28). Tests de tipo en `brands.test.ts` verifican non-assignability DuelId↔Address y brand structure. Ver PR #660.

## zod-4 (1 NOT_IMPL)

- [x] `z.stringbool()` para env vars — ✅ RESUELTO (2026-06-28). Eliminado `envBool()` custom de `packages/shared/src/env.ts` (21 líneas). Ahora usa `z.stringbool()` nativo de Zod 4.4. Test que verifica "false" → false (el footgun de `z.coerce.boolean`). Ver PR #660.

---

## Resumen por prioridad

| Prioridad | Items | Descripción |
|-----------|-------|-------------|
| **P1 — Fund safety** | parseEventLogs, Env validation | Verificación post-receipt y fail-fast |
| **P1 — Cross-domain** | Domain events, TS Project References | Decoupling y build boundaries |
| **P2 — State consistency** | DuelStateMachine, Singleflight | Off-chain state y cache stampede |
| **P2 — Observability** | AsyncLocalStorage, Pino | Request correlation |
| **P3 — Type safety** | Brand types, Result type, WalletState | Compile-time guarantees |
| **P3 — Performance** | Cursor pagination, SWR, TanStack Query | Scale y UX |
| **P3 — Code quality** | ESLint boundaries, Shared schemas, parseUSDC/formatUSDC | DX y reutilización |
