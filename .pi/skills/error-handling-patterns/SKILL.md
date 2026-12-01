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

> Verificado: 2026-11-24 — Zod 4.6.7 latest (https://github.com/colinhacks/zod/releases/tag/v4.6.7), repo pin 4.6.7 (`apps/web`) / `^4.6.7` (`apps/worker`, `packages/shared`); Effect latest 4.1.7 (2026-11-27; 4.1.5–4.1.7 no tocan `CircuitBreaker`/`Schedule`/`Cause`; 4.1.7: fix `Pool.get` que colgaba tras failed acquisition + `ClusterCron` sin reintento de runs fallidas — https://github.com/Effect-TS/effect/releases/tag/effect%404.1.7), repo pin exacto `4.1.4` (`apps/worker/package.json:43`); viem latest 2.58.4 (https://github.com/wevm/viem/releases), repo pin exacto `2.57.16` — los fixes de error handling de 2.57.18+/2.58.x NO estan aplicados (ver §viem); pino 10.4.0 (https://github.com/pinojs/pino/releases/tag/v10.4.0). Effect 4.x stable GA 2026-09-30, LTS hasta Sep 2029. Sin advisories abiertos que alcancen al pin: los GHSA conocidos de Effect no aplican a 4.1.x: ReDoS `Schema.TemplateLiteral` ≤3.22.0 (https://github.com/advisories/GHSA-7589-6fvf-x4pw), cookie injection @effect/platform <0.97.1 (https://github.com/advisories/GHSA-chp3-j5qr-2vfr), ALS pollution <3.20.0 (https://github.com/advisories/GHSA-38f7-945m-qr2g); si se usa `Schema.TemplateLiteral` con ≥2 spans en input no confiable, aplicar length-check a la entrada (https://github.com/advisories/GHSA-7589-6fvf-x4pw); viem sin advisories abiertos (https://api.github.com/advisories?ecosystem=npm&affects=viem). Base: viem 2.58.x BaseError.walk, Error.cause/chain walking, AsyncLocalStorage (Node 22+), React 19 root callbacks, TS 6 narrowing en catch, neverthrow safeTry, Effect-TS CircuitBreaker. URLs: https://github.com/colinhacks/zod/releases/tag/v4.6.6, https://github.com/tc39/proposals, https://effect.website/blog/releases/effect/40, https://github.com/wevm/viem/releases/tag/viem%402.58.0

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

### viem 2.57.x → 2.58.4 — Delta relevante para CryptoDuels (actualizado 2026-11-24, latest 2.58.4)

viem 2.57.x/2.58.x (latest 2.58.4, https://github.com/wevm/viem/releases) — breaking changes de modular entrypoints REMOVED y `logIndex`/`transactionIndex` bigint→number no afectan error handling. **Sin breaking changes relevantes para error handling.** El repo pinnea `viem 2.57.16` (exacto, sin `^`): todo lo de 2.57.18+ sigue fuera hasta el bump. Cambios relevantes:

1. **parseSiweMessage: fix para `resources` truncamiento** (PR [#5132](https://github.com/wevm/viem/pull/5132)) — corregía pérdida/truncamiento del campo `resources` cuando aparecía en `statement`/`URI`. **ALTO impacto**: CryptoDuels usa SIWE para autenticacion WS. Si algun cliente envia un SIWE message con `Resources:` en el body, este fix es critico. Ver: https://github.com/wevm/viem/pull/5132

2. **waitForTransactionReceipt: timeout/isolamiento por llamada** (PR [#5142](https://github.com/wevm/viem/pull/5142)) — cada llamada ahora respeta sus propios `timeout`/`confirmations`/`pollingInterval`/`retryCount` en concurrencia. Antes, llamadas concurrentes al mismo hash heredaban las opciones de la primera. **ALTO impacto**: el worker puede hacer polls concurrentes (ej: monitor de tx del operator wallet + verificacion de resultado). Ver: https://github.com/wevm/viem/pull/5142

3. **OP Stack: dispute game block exacto** (PR [#5130](https://github.com/wevm/viem/pull/5130)) — `getGame`/`getTimeToNextL2Output` tratan el dispute game en el bloque L2 exacto como cobertura. **Relevante para Ronin** (OP Stack post-hardfork). Ver: https://github.com/wevm/viem/pull/5130

4. **getStorageValues: batch storage slots** (PR [#5124](https://github.com/wevm/viem/pull/5124)) — nueva accion para lectura batch de storage slots. **Uso potencial**: verificar multiples storage slots de un contrato (ej: config de tiers, balances) en una sola llamada RPC. Ver: https://github.com/wevm/viem/pull/5124

5. **HTTP transport: retry JSON-RPC errors from non-2xx + Retry-After** (2.57.x) — el transport `http` ahora reintent automaticamente errores JSON-RPC que llegan desde respuestas HTTP no-2xx, y respeta el header `Retry-After`. **ALTO impacto para resiliencia RPC del worker**: las llamadas a Ronin node que reciben 5xx transitorias se reintentan sin cambiar el codigo del caller. Ver: https://github.com/wevm/viem/releases/tag/viem%402.57.17

6. **watchContractEvent: eth_getLogs fallback no se bloquea** (2.57.x) — cuando el rango de bloques excede el limite de la RPC, el fallback `eth_getLogs` no se queda colgado (stalled). **ALTO impacto worker**: la suscripcion on-chain de eventos (DuelResolved, Deposited, etc.) no se congela por rangos grandes. Ver: https://github.com/wevm/viem/releases/tag/viem%402.57.17

7. **`decodeAbiParameters` con límite de tamaño** (2.57.18, PR [#5483](https://github.com/wevm/viem/pull/5483)) — los `bytes`/`string` decodificados se limitan a 32× el tamaño de entrada; por encima lanza `AbiDecodingSizeLimitExceededError`. **ALTO impacto fondos**: el worker decodifica `receipt.logs` y resultados de `eth_call`; una respuesta RPC malformada deja de poder inflar memoria. Clasificar el error nuevo como `RPC_MALFORMED_OUTPUT` (reintentar es inútil), no como `INTERNAL_ERROR`. **No incluido en el pin 2.57.16.**

8. **`waitForTransactionReceipt`: sin poller huérfano si el `timeout` saltó en la primera lectura** (2.58.0, PR [#5543](https://github.com/wevm/viem/pull/5543)) — antes el polling arrancaba igual y quedaba vivo contra la RPC. **ALTO impacto**: el monitor de tx del operator wallet y la verificación de resultado usan receipts con timeout; un poller huérfano consume la cuota RPC de Ronin que necesitan el resto de jugadores concurrentes.

9. **OP Stack: `getWithdrawalStatus`/`waitToProve`/`getTimeToProve`/`getGame`/`getL2Output` ya no lanzan `TypeError`** en cadenas fault-proof sin `disputeGameFactory` (2.58.0, PR [#5548](https://github.com/wevm/viem/pull/5548)): leen la factory desde el portal. **Relevante para retiros USDC en Ronin** (OP Stack): un `TypeError` no es `BaseError`, así que `catch (error instanceof BaseError)` no lo captura y se escapa como `INTERNAL_ERROR` sin código accionable.

10. **Clases de error ABI con `name` correcto** (2.58.0, PR [#5524](https://github.com/wevm/viem/pull/5524)) — `InvalidAbiEncodingTypeError`, `InvalidAbiDecodingTypeError`, `InvalidSerializedTransactionTypeError` ahora setean su `name` documentado. En <2.58.0 no ramifiques por `error.name` para esas clases: usa `instanceof`.

11. **`parseEventLogs`/`decodeEventLog` y `formatLog` más rápidos** (2.58.0, PR [#5543](https://github.com/wevm/viem/pull/5543)) — eventos preparados una vez por llamada y lookup por selector; `formatLog` asigna `args`/`eventName` en vez de spread. Beneficio directo en la ruta de verificación de fondos (un `parseEventLogs` por receipt) y en el log de wide events por cada movimiento de fondos.

12. **SIWE hardened** (2.58.1–2.58.3, [#5580](https://github.com/wevm/viem/pull/5580)/[#5609](https://github.com/wevm/viem/pull/5609)) — `parseSiweMessage`/`validateSiweMessage` rechazan CR/LF/U+2028 en `statement`, `validateSiweMessage` asume origin `https` y `requestId` sin saltos de línea. **ALTO impacto**: la autenticación WS de CryptoDuels usa SIWE; un cliente que firme un statement con esas líneas en blanco dejará de parsearse en el bump. El worker debe rechazar esas líneas antes de construir el message. **No incluido en el pin 2.57.16**.

13. **HTTP transport: empty body → `HttpRequestError`** (2.58.x, [#5578](https://github.com/wevm/viem/pull/5578)) — una respuesta HTTP no-2xx con body vacío ya no falla en el parse genérico: lanza `HttpRequestError` tipado. **Medio impacto**: el clasificador de errores RPC del worker (ver §7, `RPC_MALFORMED_OUTPUT`) puede ramificar por `instanceof HttpRequestError` para 5xx sin body. **No incluido en el pin 2.57.16**.

14. **`validateTypedData` valida longitud de arrays fijos** (2.58.x, [#5556](https://github.com/wevm/viem/pull/5556)) — EIP-712 con arrays de tamaño fijo mal dimensionados fallan ahora en validación, no en encoding. **Bajo impacto**: CryptoDuels no usa typed data hoy (SIWE usa `personal_sign`).

> Para la lista completa de breaking changes en 2.57.x (modular entrypoints REMOVED, `logIndex`/`transactionIndex` bigint→number): ver skill `frontend-web3` §14 y skill `usdc-erc20-approval-flows`.

### Reglas clave

- **Contratos usan custom errors** — no require strings (ahorra gas)
- **Backend mapea reverts a errores tipados** — nunca exponer raw revert data al cliente
- **Mensajes UI en espanol** — user-facing sigue el locale del proyecto
- **Evitar try/catch generico en handlers** — capturar solo errores esperados, re-throw el resto

## CryptoDuels: Operaciones con fondos

### NEVER-PAUSE invariant

`withdraw()` y `cancelDuel()` NUNCA se bloquean por errores del sistema. El jugador los ejecuta on-chain directamente sin pasar por el worker. Un error handler que pausa estas rutas es un bug de diseño.

> Detalle completo: `.pi/skills/resilience-patterns` → Degraded Mode Hierarchy.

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
- Logger: **pino 10.4.0** (`apps/worker/src/logger.ts`, último estable, https://github.com/pinojs/pino/releases/tag/v10.4.0) con `redact` de paths sensibles. El wide event de fondos va en **una** línea: con miles de conexiones concurrentes, N líneas por operación son N× el coste de serialización y de ingesta en el log drain.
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

> Implementación completa con error tracking fallback e inline typing en `references/async-context-and-react19.md`.

### Worker: Result type en WS handlers

Dominio devuelve `Result<T, DuelError>`; el boundary WS convierte a mensaje de red. No mezclar paradigmas en la misma capa: boundary siempre try/catch, dominio puede usar Result para pipelines de 4+ pasos.

> Ejemplo completo (neverthrow, wrapper de viem call) en `references/proposals-and-neverthrow.md`.

## Validacion con Zod 4.x — cambios críticos

Zod 4.x introdujo cambios que afectan directamente error handling y validacion de inputs en CryptoDuels.

### Zod 4.6.x: lazy error maps (4.6+) — latest: 4.6.7 (https://github.com/colinhacks/zod/releases/tag/v4.6.7)

Error maps en Zod ahora corren de forma lazy: se ejecutan al primer `.read()` de `result.error`, no al `.parse()`/`.safeParse()`. Esto significa que **side-effects en error map no corren si nadie lee el error**, y `.validate()` (boolean-only) NO expone los issues — `safeParse` sigue siendo necesario en fronteras para logging/respuesta de error.

**Impacto en CryptoDuels**: en los boundaries del WS donde se loguea `result.error` para debugging, los error maps se ejecutarán correctamente al acceder a la propiedad. Pero en caminos donde se descarta el error sin lectura (`if (!result.ok) return` sin log), el error map NO se ejecuta. No es un bug — es intencional. Ver: https://github.com/colinhacks/zod/pull/6519 y https://github.com/colinhacks/zod/pull/6547

### Zod 4.6.6: bounds de tamaño antes de parsear elementos (DoS en el boundary WS)

4.6.6 comprueba los límites de `array`/`set`/`map` **antes** de parsear los elementos (commit `fix(v4): check array, set and map size bounds before parsing elements`, #6652): un array sobredimensionado se rechaza sin recorrer sus elementos.

```typescript
// Boundary WS: el .max() ahora corta ANTES de iterar los elementos
const duelActionsSchema = z.object({ actions: z.array(actionSchema).max(64) })
```

**Impacto en CryptoDuels**: en las fronteras del WS un array sin `.max()` sigue siendo un vector de coste lineal por mensaje — el fix no sustituye al límite, lo hace barato. Declarar siempre `.max()` en arrays de entrada del cliente (`actions`, `leaderboard`, lotes de mensajes): con miles de conexiones concurrentes, un parse completo por elemento y por mensaje multiplica el CPU del worker single-thread. Ver: https://github.com/colinhacks/zod/releases/tag/v4.6.6

### Zod 4.6.6: incidente de supply chain (credencial git comprometida)

Seis commits maliciosos se empujaron a `main` el 21 de septiembre con una credencial git comprometida; se revirtieron el mismo día (#6620) y **ninguno llegó a npm**. El release 4.6.6 documenta su procedencia npm (`284243fb`, copia pre-rewrite de `9c219833` con contenido idéntico).

**Acción en CryptoDuels**: la garantía ya está aplicada por `hooks-guard` + `pnpm install --frozen-lockfile` (lockfiles solo los escribe pnpm); no instalar `zod` por fuera de `pnpm`, no ejecutar `npm install` y no aceptar un `zod` sin provenance en revisión de PR. Ver: https://github.com/colinhacks/zod/releases/tag/v4.6.6

### Zod 4.4.3: catch() behavior restaurado (#5939) — latest: 4.6.7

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

> **Nota CryptoDuels**: el proyecto usa **Effect-TS** como production path para resiliencia RPC. Su `CircuitBreaker` + `Schedule` retry con backoff + `Effect.timeout` ya implementan estos patrones en la base de codigo. Usar Effect-TS CircuitBreaker sobre el patron manual cuando se trabaja con RPC calls del worker (Ronin node, VRF oracle). Ver `.pi/skills/resilience-patterns` para el catalogo completo de patrones Effect-TS.
>
> **Estado version**: `effect@4.1.7` latest (2026-11-27; 4.1.5–4.1.7 patches sin cambios en `CircuitBreaker`/`Schedule`/`Cause`; 4.1.7 corrige `Pool.get` que colgaba tras failed acquisition y `ClusterCron` ya no reintenta runs fallidas — https://github.com/Effect-TS/effect/releases/tag/effect%404.1.7); repo pinna `4.1.4` exacto (`apps/worker/package.json:43`). El stable GA fue 2026-09-30 con LTS: bug fixes hasta Sep 2029 (mínimo 3 años desde cualquier 5.0) — https://effect.website/blog/releases/effect/40; core rebuild zero-dependency, ~5x bundle menor, 86% menos memoria por fiber. 4.1.3 añadió `Rational`, `ByteSize` branded bigint y Schema perf; `transformOrFail` renombrado a `transformEffect` (search-and-replace). **4.1.4 no afecta este stack**: sus breaking changes son schemas generados de OpenRouter/MCP (`GenerationContentData.error`, campos nuevos en fixtures de `Model`/`BYOKKey`/`PublicEndpoint`) y `HttpApi.RedactedNames`; la resiliencia RPC (`CircuitBreaker`, `Schedule`, `Effect.timeout`, `Cause`) no cambia. **4.1.5 tampoco** (nota de compat #10704): los field maps declarados con `interface` ya no se aceptan en comparisons/schemas — migrar `interface Fields {…}` a `type Fields = {…}`. `TestClock` ya no interrumpe finalizers uninterruptible en el primer sleep — solo relevante para tests con fake clock del worker. **4.1.6/4.1.7 (latest)**: patches — 4.1.7 corrige `Pool.get` colgando tras failed acquisition y `ClusterCron` no reintenta runs fallidas (reintentar con `Effect.retry` dentro de `execute`); ninguno toca la superficie de error handling de esta skill (https://github.com/Effect-TS/effect/releases/tag/effect%404.1.7).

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

**Estado en el repo (2026-11-18): patrón implementado en al menos una ruta.** El worker usa `{ cause }` para preservar la causa original en errores de transaccion — por ejemplo `apps/worker/src/duels/creator.ts:226` envuelve un error de VRF: `throw new DuelTxHashError(txHash, { cause: err })`. Otros casos (logging de `err.cause` en `operator/effect-operator-resilience.ts`, `matchmaking/bot.ts`) acceden a `cause` en logs, pero no construyen el error con `{ cause }`. La adopcion total del patron es parcial — no todos los re-throws lo usan, pero el camino esta marcado.

**Reglas `cause` no negociables**:

- `new Error(msg, { cause })` cuando re-throw enriqueciendo contexto. NUNCA descartar el original.
- `cause` acepta cualquier valor — util para payload estructurado: `cause: { code: 'NONCE_MISMATCH', expected, actual }`.
- En logs de produccion, aplanar la cadena para error tracking / APM (no todos los formateadores siguen `cause` por defecto).
- NO usar `cause` para errores de logica de negocio que ya tienen `code` propio — el code es el contrato API, `cause` es debugging.

> Ver helper `flattenErrorChain` y ejemplos completos en `references/viem-error-walking.md`.

## AsyncLocalStorage + React 19 root callbacks

Dos mecanismos para captura/reporte transversal de errores en CryptoDuels:

- **Worker (Node.js)**: `AsyncLocalStorage` propaga `requestId`/`playerId`/`duelId` sin pasar por argumento. Un error N capas abajo conserva el contexto del request. Reglas: solo correlation context (NO state caching ni sessions). Node 22 LTS minimum (Node 24+ usa `AsyncContextFrame`); Node 22 soporta `AsyncLocalStorage` nativo. Ver: https://nodejs.org/en/about/previous-releases (v20 EOL Mar 2026, v18 EOL Mar 2025)
- **Frontend (React 19)**: `createRoot`/`hydrateRoot` exponen `onCaughtError`, `onUncaughtError`, `onRecoverableError`. Reportar errores a tu sistema de error tracking desde alla + combinar con `error.tsx` de Next.js 16 (boundaries para fallback UI; root callbacks como red de seguridad global). Ojo: definir los callbacks **override** los defaults — si quer\'es log dev-mode, llamarlo manual dentro del callback.

> Ver setup, helpers y ejemplos completos (incluyendo `error.tsx` con fallback de error tracking) en `references/async-context-and-react19.md`.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/horizon-tc39-proposals-relevantes-para-e.md`](references/horizon-tc39-proposals-relevantes-para-e.md): Horizon TC39 — proposals relevantes para error handling, Mejores Practicas, Errores Comunes, CryptoDuels Cross-References.
