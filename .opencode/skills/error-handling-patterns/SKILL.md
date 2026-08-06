---
name: error-handling-patterns
description: Master error handling patterns across languages including exceptions, Result types, error propagation, and graceful degradation to build resilient applications. Use when implementing error handling, designing APIs, or improving application reliability.
trigger: "cuando implementes error handling, Result types, o degradacion graceful"
scope: shared
auto_invoke:
  - "implementar error handling"
  - "disenar error propagation"
  - "crear Result/Either types"
  - "mejorar resiliencia de aplicacion"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-08-04 — Delta: Zod 4.4.3 catch() behavior restored (#5939), Zod 4.4.0 breaking changes (required z.undefined, .merge() throws, prototype pollution fix, tree-shaking), TC39 Error Stack Accessor Stage 3, throw expressions Stage 2, Async Context Stage 2. Base previa: viem 2.55.x BaseError.walk, Error.cause/chain walking, AsyncLocalStorage (Node 22), React 19 root callbacks, TS 6 narrowing en catch, neverthrow safeTry. URL: https://github.com/colinhacks/zod/releases/tag/v4.4.3, https://github.com/colinhacks/zod/releases/tag/v4.4.0, https://github.com/tc39/proposals

# Error Handling Patterns

Estrategias robustas de manejo de errores para aplicaciones resilientes con buena experiencia de debugging.

## Cuando usar

- Implementar error handling en features nuevas o APIs
- Debugging de issues en produccion
- Patrones retry, circuit breaker, degradacion graceful
- Manejo de errores async/concurrentes

## Contexto CryptoDuels

### Jerarquia de Errores

Errores tipados en contratos Solidity y en el backend worker/frontend.

**Smart Contracts (Solidity custom errors)**:
```solidity
error DuelNotActive(uint256 duelId, DuelStatus currentStatus);
error InsufficientBalance(address player, uint256 required, uint256 available);
error PlayerAlreadyInDuel(address player);
error InvalidTier(uint256 tierId);
error InvalidGameType(uint8 gameType);
error UnauthorizedOperator(address caller);
error WithdrawFailed(address player, uint256 amount);
```

**Backend Worker (TypeScript)**:
```typescript
// Custom errors para WebSocket handlers y matchmaking
class DuelError extends Error {
    constructor(message: string, public readonly code: string) { super(message) }
}

class PlayerNotFoundError extends DuelError { code = 'PLAYER_NOT_FOUND' }
class InsufficientBalanceError extends DuelError { code = 'INSUFFICIENT_BALANCE' }
class AlreadyInDuelError extends DuelError { code = 'ALREADY_IN_DUEL' }
class InvalidTierError extends DuelError { code = 'INVALID_TIER' }
class DuelNotActiveError extends DuelError { code = 'DUEL_NOT_ACTIVE' }
```

### Flujo: Contract revert → Backend → Frontend

```
Contract revert (custom error)
  → ethers/viem decode error
  → Worker catches, maps to WS error message
  → Frontend displays user-facing message (spanish)

Worker internal error
  → WS error message { type: 'error', code: string, message: string }
  → Frontend toast/modal
```

### Patron en WebSocket Handlers

`error` en `catch` es `unknown` (TS 4.4+, default en TS 6 con `useUnknownInCatchVariables`). NUNCA acceder a `.message` sin narrowing — usar `instanceof` o type guards.

```typescript
ws.on('message', async (raw) => {
    try {
        const msg = JSON.parse(raw.toString())
        const player = await authenticateMessage(msg) // SIWE token verification
        if (!player) return ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED' }))

        await handleAction(msg, player)
    } catch (error) {
        // 1. Custom domain errors → mapear a code estable + mensaje en espanol
        if (error instanceof DuelError) {
            return ws.send(JSON.stringify({
                type: 'error',
                code: error.code,
                message: error.message,
            }))
        }
        // 2. SyntaxError de JSON.parse → bad request, no INTERNAL_ERROR
        if (error instanceof SyntaxError) {
            return ws.send(JSON.stringify({ type: 'error', code: 'INVALID_JSON' }))
        }
        // 3. Resto: log con cause chain + respuesta generica
        logger.error('unhandled_ws_error', {
            err: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : error,
            cause: error instanceof Error ? error.cause : undefined,
        })
        ws.send(JSON.stringify({ type: 'error', code: 'INTERNAL_ERROR' }))
    }
})
```

### Patron en Contract Interactions (viem 2.x — preferido)

Usar `BaseError.walk()` + `ContractFunctionRevertedError` para capturar custom errors del contrato. Patron idiomatico viem 2.x: navega la cadena envuelta (transport → contract → revert) sin decodificar calldata manualmente.

**Reglas no negociables**:

- `error instanceof BaseError` antes de `walk()` — proteccion frente a errores no-viem.
- Verificar revert con `instanceof ContractFunctionRevertedError` (no solo truthy).
- Custom error en el ABI (sino `errorName` queda vacio).
- Pre-validar con `simulateContract` — detecta revert antes de firmar (ahorra gas).
- Preservar revert original como `cause` al re-throw como worker domain error.

> Ver detalle completo (codigo, comparativa con `decodeErrorResult`, `Error.cause` chain walking) en `references/viem-error-walking.md`.

### Reglas clave

- **Contratos usan custom errors** — no require strings (ahorra gas)
- **Backend mapea reverts a errores tipados** — nunca exponer raw revert data al cliente
- **Mensajes UI en espanol** — user-facing sigue el locale del proyecto
- **Evitar try/catch generico en handlers** — capturar solo errores esperados, re-throw el resto

## CryptoDuels: Operaciones con fondos

### NEVER-PAUSE invariant

`withdraw()` y `cancelDuel()` NUNCA se bloquean por errores del sistema. El jugador los ejecuta on-chain directamente sin pasar por el worker. Un error handler que pausa estas rutas es un bug de diseño.

> Detalle completo: `.opencode/skills/resilience-patterns` → Degraded Mode Hierarchy.

### Logs JSON estructurados para fondos

Todo movimiento de fondos DEBE loggear en JSON estructurado con este shape minimo:

```typescript
// Ops: deposit | withdraw | create_duel | cancel_duel | claim_win | resolve_timeout
logger.info('funds_moved', {
    action,
    playerId: getAddress(address),    // checksummed (viem)
    amount: amount.toString(),         // BigInt → string (nunca BigInt nativo en JSON)
    txHash: receipt.transactionHash,
    blockNumber: receipt.blockNumber,
    timestamp: new Date().toISOString(),
    error: err ? { name: err.name, message: err.message, code: err.code, chain: flattenErrorChain(err) } : undefined,
})
```

- Loggear en el handler raíz, no en cada capa (evita duplicados)
### On-chain verification: receipt OK pero event incorrecto

Un receipt con `status: 'success'` NO garantiza que el evento esperado exista o tenga los args correctos. Siempre verificar con `parseEventLogs` (viem):

```typescript
const logs = parseEventLogs({ abi: vaultAbi, logs: receipt.logs, eventName: 'Deposited' })
if (logs.length === 0) {
    throw new Error('Deposit receipt OK but Deposited event missing', {
        cause: { txHash: receipt.transactionHash, expectedPlayer, expectedAmount },
    })
}
const ev = logs[0].args
if (ev.player !== expectedPlayer || ev.amount !== expectedAmount) {
    throw new Error('Deposit amount mismatch', {
        cause: { txHash: receipt.transactionHash, expected: { expectedPlayer, expectedAmount }, actual: ev },
    })
}
```

Aplicar en: `Deposited`, `Withdrawn`, `DuelCreated`, `DuelResolved`. Receipt OK ≠ event correcto.

### Frontend: WalletState discriminated union

No usar `error: any` ni `error: Error | null`. Usar discriminated union que refleje todos los estados posibles del wallet en el duel flow:

```typescript
type WalletErrorCode = 'USER_REJECTED' | 'INSUFFICIENT_FUNDS' | 'NETWORK_ERROR' | 'APPROVAL_MISMATCH' | 'DEPOSIT_MISMATCH'
type WalletState =
    | { status: 'idle' } | { status: 'connecting' }
    | { status: 'connected'; address: Address; balance: bigint }
    | { status: 'approving'; amount: bigint }
    | { status: 'depositing'; amount: bigint; txHash?: Hex }
    | { status: 'error'; code: WalletErrorCode; message: string }
    | { status: 'success'; txHash: Hex }

if (state.status === 'error') {
    return <ErrorBanner code={state.code} message={state.message} />  // TS narrowed
}
```

### Next.js 16.2: error.tsx con unstable_retry

`unstable_retry()` combina `router.refresh()` + `reset()` — preferable a `reset()` cuando el error viene de RSC/data fetching (re-fetches, no solo limpia el boundary).

> Implementación completa con Sentry fallback e inline typing en `references/async-context-and-react19.md`.

### Worker: Result type en WS handlers

Dominio devuelve `Result<T, DuelError>`; el boundary WS convierte a mensaje de red. No mezclar paradigmas en la misma capa: boundary siempre try/catch, dominio puede usar Result para pipelines de 4+ pasos.

> Ejemplo completo (neverthrow, wrapper de viem call) en `references/proposals-and-neverthrow.md`.

## Validacion con Zod 4.x — cambios críticos

Zod 4.x introdujo cambios que afectan directamente error handling y validacion de inputs en CryptoDuels.

### Zod 4.4.3: catch() behavior restaurado (#5939)

En v4.4.0-4.4.2, `z.object().catch()` y `z.object().prefault()` perdian validaciones cuando las keys no existian en el input. La validacion se saltaba silenciosamente, causando que errores de formato se perdieran.

```typescript
// Zod 4.4.3+: catch con keys ausentes ahora valida antes de fallback
const schema = z.object({
    amount: z.string().transform(Number).optional().catch(0),
})

// Input sin 'amount' → catch se aplica SOLO si la validacion de transform falla
// (si la key ausente es permitida por .optional(), no hay catch — undefined)
```

**Impacto en CryptoDuels**: si usabas `.catch()` con `.optional()` para campos ausentes, el comportamiento ahora es correcto. Verificar que los handlers WS que parsean mensajes de jugador (donde campos opcionales se ausentan) no dependian del viejo catch-silent. Ver: https://github.com/colinhacks/zod/pull/5939

### Zod 4.4.0: cambios relevantes para error handling

| Cambio | Impacto | Accion |
|--------|---------|--------|
| `z.undefined()` property required | Los campos con `z.undefined()` son ahora obligatorios. La key debe existir en el input, aunque su valor sea `undefined`. | Verificar esquemas de validacion que usan `z.undefined()` — si la key es opcional, usar `.optional()` en vez. |
| `.merge()` throws con refinements | `.merge()` ahora lanza error si el receiver tiene `.refine()`. | Reemplazar `.merge()` con `.extend()` o `.safeExtend()` en composition. Ver: [#5856](https://github.com/colinhacks/zod/pull/5856) |
| `z.base64()` rejects whitespace | Whitelist rejected in base64 validation (closing `atob()` bypass). | Si validabas base64 con espacios, actualizar el formato de entrada. |
| `z.httpUrl()` strict | URLs `https:/example.com` sin slash despues del protocol ahora se rechazan. | Verificar que no haya URLs malformadas en validaciones on-chain. |
| Tree-shaking `sideEffects: false` | Bundlers pueden remover validadores no usados (Next.js/Turbopack). | Beneficio automaticos — no requiere cambios. Ver: [#5897](https://github.com/colinhacks/zod/pull/5897) |
| Prototype pollution fix | `__proto__` keys skipped in object catchall paths. | Seguridad extra — si usabas catchall para validar inputs de usuario, ya no puede crear propiedades prototipo. Ver: [#5898](https://github.com/colinhacks/zod/pull/5898) |

### Zod 4.4.0: JSON Schema `$defs` redundant `id`

JSON Schema conversion via `z.toJSONSchema()` ahora strips redundant `id` fields from `$defs` entries. Si tenias consumers que leian esos `id` fields directamente, podrian romper. Ver: [#5759](https://github.com/colinhacks/zod/pull/5759)

## Patrones TypeScript

### Result Type

```typescript
type Result<T, E = Error> = { ok: true; value: T } | { ok: false; error: E };

function Ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

function Err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

// Uso
function parseJSON<T>(json: string): Result<T, SyntaxError> {
  try {
    return Ok(JSON.parse(json) as T);
  } catch (error) {
    return Err(error as SyntaxError);
  }
}

const result = parseJSON<User>(userJson);
if (result.ok) {
  console.log(result.value.name);
} else {
  console.error("Parse failed:", result.error.message);
}

// Encadenar Results
function chain<T, U, E>(
  result: Result<T, E>,
  fn: (value: T) => Result<U, E>,
): Result<U, E> {
  return result.ok ? fn(result.value) : result;
}
```

### Async Error Handling

```typescript
async function fetchUserOrders(userId: string): Promise<Order[]> {
  try {
    const user = await getUser(userId);
    return await getOrders(user.id);
  } catch (error) {
    if (error instanceof NotFoundError) return [];
    if (error instanceof NetworkError) return retryFetchOrders(userId);
    throw error; // Re-throw inesperados
  }
}
```

### Error Aggregation

Recolectar multiples errores en vez de fallar en el primero.

```typescript
class ErrorCollector {
  private errors: Error[] = [];

  add(error: Error): void { this.errors.push(error); }
  hasErrors(): boolean { return this.errors.length > 0; }
  getErrors(): Error[] { return [...this.errors]; }

  throw(): never {
    if (this.errors.length === 1) throw this.errors[0];
    throw new AggregateError(this.errors, `${this.errors.length} errors occurred`);
  }
}

// Uso: validar multiples campos
function validateUser(data: unknown): User {
  const errors = new ErrorCollector();
  if (!data.email) errors.add(new ValidationError("Email is required"));
  else if (!isValidEmail(data.email)) errors.add(new ValidationError("Email is invalid"));
  if (!data.name || data.name.length < 2) errors.add(new ValidationError("Name min 2 chars"));
  if (!data.age || data.age < 18) errors.add(new ValidationError("Age must be >= 18"));

  if (errors.hasErrors()) errors.throw();
  return data as User;
}
```

## Patrones de Resiliencia

### Circuit Breaker

Prevenir fallos en cascada en sistemas distribuidos.

```typescript
type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime: number | null = null;

  constructor(
    private failureThreshold = 5,
    private timeoutMs = 60_000,
    private successThreshold = 2,
  ) {}

  async call<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (Date.now() - (this.lastFailureTime ?? 0) > this.timeoutMs) {
        this.state = 'HALF_OPEN';
        this.successCount = 0;
      } else {
        throw new Error('Circuit breaker is OPEN');
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;
    if (this.state === 'HALF_OPEN') {
      this.successCount++;
      if (this.successCount >= this.successThreshold) {
        this.state = 'CLOSED';
      }
    }
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    if (this.failureCount >= this.failureThreshold) {
      this.state = 'OPEN';
    }
  }
}

// Uso
const breaker = new CircuitBreaker();
const data = await breaker.call(() => externalApi.getData());
```

### Graceful Degradation

Proveer funcionalidad fallback cuando ocurren errores.

```typescript
async function withFallback<T>(
  primary: () => Promise<T>,
  fallback: () => Promise<T>,
  logError = true,
): Promise<T> {
  try {
    return await primary();
  } catch (error) {
    if (logError) console.error('Primary failed:', error);
    return fallback();
  }
}

// Uso
const profile = await withFallback(
  () => fetchFromCache(userId),
  () => fetchFromDatabase(userId),
);

// Multiples fallbacks
async function tryFirst<T>(...fns: (() => Promise<T>)[]): Promise<T | null> {
  for (const fn of fns) {
    try { return await fn(); } catch { /* next */ }
  }
  return null;
}

const rate = await tryFirst(
  () => apiProvider1.getRate(currency),
  () => apiProvider2.getRate(currency),
  () => cache.getRate(currency),
) ?? DEFAULT_RATE;
```

### Retry con Exponential Backoff

```typescript
async function retry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  backoffFactor = 2,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts - 1) {
        await new Promise(r => setTimeout(r, backoffFactor ** attempt * 1000));
      }
    }
  }
  throw lastError;
}

// Uso
const data = await retry(() => fetch(url).then(r => r.json()), 3);
```

## Error.cause (ES2022 — Node 20+)

Estandar para encadenar errores preservando el original. Reemplaza patrones legacy (`error.originalError`, `error.inner`).

**Reglas `cause` no negociables**:

- `new Error(msg, { cause })` cuando re-throw enriqueciendo contexto. NUNCA descartar el original.
- `cause` acepta cualquier valor — util para payload estructurado: `cause: { code: 'NONCE_MISMATCH', expected, actual }`.
- En logs de produccion, aplanar la cadena para Sentry/Datadog (no todos los formateadores siguen `cause` por defecto).
- NO usar `cause` para errores de logica de negocio que ya tienen `code` propio — el code es el contrato API, `cause` es debugging.

> Ver helper `flattenErrorChain` y ejemplos completos en `references/viem-error-walking.md`.

## AsyncLocalStorage + React 19 root callbacks

Dos mecanismos para captura/reporte transversal de errores en CryptoDuels:

- **Worker (Node.js)**: `AsyncLocalStorage` propaga `requestId`/`playerId`/`duelId` sin pasar por argumento. Un error N capas abajo conserva el contexto del request. Reglas: solo correlation context (NO state caching ni sessions). Node 22 LTS minimum (Node 24+ usa `AsyncContextFrame`); Node 22 soporta `AsyncLocalStorage` nativo. Ver: https://nodejs.org/en/about/previous-releases (v20 EOL Mar 2026, v18 EOL Mar 2025)
- **Frontend (React 19)**: `createRoot`/`hydrateRoot` exponen `onCaughtError`, `onUncaughtError`, `onRecoverableError`. Reportar a Sentry desde alla + combinar con `error.tsx` de Next.js 16 (boundaries para fallback UI; root callbacks como red de seguridad global). Ojo: definir los callbacks **override** los defaults — si quer\'es log dev-mode, llamarlo manual dentro del callback.

> Ver setup, helpers y ejemplos completos (incluyendo `error.tsx` con fallback de Sentry) en `references/async-context-and-react19.md`.

## Horizon TC39 — proposals relevantes para error handling

Propuestas ECMAScript que impactan error handling. Todas NO USAR en produccion — informational only.

### Stage 3 (espec completa, en implementacion)

**Error Stack Accessor** — `Error.prototype.stack` se convierte en configurable (getter/setter). Permite programatically acceder/modificar stack traces de errores custom, incluyendo los propios (antes `error.stack = 'x'` se ignoraba). Habilita: error wrapping con contexto, stack trace filtering interno, debug tooling. Ver: https://github.com/tc39/proposal-error-stack-accessor / proposal-error-stack-accessor / [notes 2026-05](https://github.com/tc39/notes/blob/HEAD/meetings/2026-05/may-19.md#error-stack-accessor-for-stage-3)

### Stage 2 (bloom, spec inicial, en desarrollo)

**Throw Expressions** — `try { ... } catch { ... }` como expresion. Podria reemplazar `Result<T, E>` en futuro: `const result = try { parse(value) } catch { Err(e) }`. Ver: https://github.com/tc39/proposal-throw-expressions / [notes 2024-06](https://github.com/tc39/notes/blob/HEAD/meetings/2024-06/june-11.md#throw-expressions)

**Async Context** — `AsyncContext` global para propagacion de contexto async sin `AsyncLocalStorage` manual. Ver: https://github.com/tc39/proposal-async-context / [notes 2026-05](https://github.com/tc39/notes/blob/HEAD/meetings/2026-05/may-20.md#asynccontext-stage-2-web-integration-status-update)

### Decision rapida — cuando usar Result propio vs try/catch nativo:

| Caso | Usar |
|------|------|
| Flujo lineal con 2-3 pasos, errores simples | try/catch nativo |
| Pipeline de 5+ pasos, errores tipados, propagacion frecuente | `safeTry` + Result |
| Boundary HTTP/WS handler (capa final) | try/catch (necesitas mapear a respuesta) |
| Logica de dominio pura con resultado esperado de fallo | Result type |

> Ver ejemplo `safeTry` con generators y detalle TC39 en `references/proposals-and-neverthrow.md`.

## Mejores Practicas

1. **Fail fast** — validar input temprano, fallar rapido
2. **Preservar contexto** — stack traces, metadata, timestamps
3. **Mensajes significativos** — que paso y como solucionarlo
4. **Logging apropiado** — errores reales si, fallos esperados no saturar logs
5. **Manejar en el nivel correcto** — capturar donde se puede actuar
6. **Limpiar recursos** — try-finally, context managers, disposables
7. **No tragar errores** — logear o re-throw, nunca ignorar silenciosamente
8. **Errores tipados** — usar errores con tipos cuando sea posible

## Errores Comunes

- **Catch demasiado amplio** — `catch (error)` sin filtrar oculta bugs
- **Catch vacios** — tragar errores silenciosamente
- **Log + re-throw** — crea entradas de log duplicadas
- **No limpiar recursos** — olvidar cerrar archivos, conexiones
- **Mensajes pobres** — "Error occurred" no ayuda a nadie
- **Ignorar errores async** — unhandled promise rejections
- **`console.warn` + `continue` en loops** — silencia datos incompletos. El caller recibe un resultado parcial sin saber que falta informacion. Usar `throw BusinessRuleError` para fail-fast. (Detectado: PR #80, Calculator)
- **`catch (error)` sin extraer mensaje** — descarta el mensaje de error original. Siempre capturar `catch (error)` y extraer `error.message` para logging/UX. (Detectado: PR #80, LoginForm)
- **`catch { return fallback }` sin `reportError`** — defensive wrappers que retornan valor por defecto sin reportar a Sentry. El error desaparece silenciosamente. SIEMPRE `reportError(...)` antes del fallback. (Detectado: enterprise-review Feb 2026, auth.ts safeHashForLog)
- **`return 0` como fallback de modelo desconocido** — oculta bugs en runtime. Usar exhaustive check (`const _exhaustive: never = x`) para atrapar en compilacion. (Detectado: PR #80, Calculator)
- **`catch { counts[key] = 0 }` en loops de query** — error silenciado produce datos que parecen validos (0 rows). En verificaciones de integridad, `0 === 0` pasa como "correcto" cuando ambas queries fallaron. Usar `null` para distinguir "fallo" de "vacio" y fallar explicitamente en validacion. (Detectado: enterprise-review Mar 2026, dr-drill.mjs countRows)
- **`catch {}` en error boundaries sin fallback logging** — Cuando `Sentry.captureException` falla (ad-blocker, red caida), el error original se pierde completamente. SIEMPRE `catch (sentryError) { console.error(...) }` como ultimo recurso — los log drains de Vercel lo capturan. (Detectado: enterprise-review Mar 2026, error.tsx root + dashboard)
- **NO filtrar bearer credentials completos a Sentry** — `sessionToken`, `refreshToken`, API keys NUNCA van enteros en `metadata`. Usar prefix de 8 chars para correlacion: `sessionTokenPrefix: token.slice(0, 8)`. Un Sentry comprometido expone credenciales activas. (Detectado: enterprise-review Mar 2026, auth.ts 3 ubicaciones)
- **NO `return null` en catch generico de SIWE verify** — Si la verificacion SIWE retorna `null` ante errores de infra (RPC caido, nonce mismatch), el usuario ve "firma invalida" cuando el problema es la infra. SIEMPRE distinguir errores de auth de errores de infraestructura.
- **`z.merge()` throwing en Zod 4.4.0** — `.merge()` ahora lanza si el receiver tiene `.refine()`. Si dependias de merge con refinements, cambiar a `.extend()` o `.safeExtend()`. (Detectado: Zod v4.4.0 changelog, [#5856](https://github.com/colinhacks/zod/pull/5856))
- **`catch()` silent en Zod v4.4.0-4.4.2** — `.catch()` y `.prefault()` saltaban validacion cuando keys ausentes. Corregido en v4.4.3 (#5939). Si habias workarounds para este bug, removerlos. (Zod v4.4.3, [#5939](https://github.com/colinhacks/zod/pull/5939))

> Verificado: 2026-08-04 — Delta: Zod 4.4.3 catch() restored (#5939), Zod 4.4.0 (required z.undefined, .merge() throws, prototype pollution, tree-shaking), TC39 Error Stack Accessor → Stage 3, throw expressions → Stage 2, Node 22 LTS baseline. Base previa: viem 2.55.x BaseError.walk, Error.cause/chain walking, AsyncLocalStorage (Node 22), React 19 root callbacks, TS 6 narrowing en catch, neverthrow safeTry.

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| **NEVER-PAUSE invariant**: withdraw/cancelDuel siempre disponibles | `resilience-patterns` → Degraded Mode Hierarchy |
| Circuit breaker, retry con backoff, timeouts | `resilience-patterns` |
| Validacion de inputs antes de propagar errores | `data-validation-patterns` |
| Autenticacion SIWE — distinguir auth vs infra errors | `siwe-authentication` |
| Concurrencia — errores en mutex y nonce queue | `concurrency-patterns` |
| Logging estructurado de errores (wide events) | `logging-best-practices` |
| Errores en eventos on-chain (VRF, contract reverts) | `on-chain-event-listener` |