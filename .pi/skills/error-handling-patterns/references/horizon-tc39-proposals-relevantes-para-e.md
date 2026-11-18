# error-handling-patterns — material de referencia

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
- **`catch { return fallback }` sin `reportError`** — defensive wrappers que retornan valor por defecto sin reportar el error al sistema de telemetría. El error desaparece silenciosamente. SIEMPRE `reportError(...)` antes del fallback. (Detectado: enterprise-review Feb 2026, auth.ts safeHashForLog)
- **`return 0` como fallback de modelo desconocido** — oculta bugs en runtime. Usar exhaustive check (`const _exhaustive: never = x`) para atrapar en compilacion. (Detectado: PR #80, Calculator)
- **`catch { counts[key] = 0 }` en loops de query** — error silenciado produce datos que parecen validos (0 rows). En verificaciones de integridad, `0 === 0` pasa como "correcto" cuando ambas queries fallaron. Usar `null` para distinguir "fallo" de "vacio" y fallar explicitamente en validacion. (Detectado: enterprise-review Mar 2026, dr-drill.mjs countRows)
- **`catch {}` en error boundaries sin fallback logging** — Si el sistema de error tracking falla (red caida, cuota excedida), el error original se pierde completamente. SIEMPRE `catch (reportError) { console.error(...) }` como ultimo recurso — los log drains de Vercel lo capturan. (Detectado: enterprise-review Mar 2026, error.tsx root + dashboard)
- **NO filtrar bearer credentials completos al sistema de error tracking** — `sessionToken`, `refreshToken`, API keys NUNCA van enteros en `metadata`. Usar prefix de 8 chars para correlacion: `sessionTokenPrefix: token.slice(0, 8)`. Un proveedor comprometido expone credenciales activas. (Detectado: enterprise-review Mar 2026, auth.ts 3 ubicaciones)
- **NO `return null` en catch generico de SIWE verify** — Si la verificacion SIWE retorna `null` ante errores de infra (RPC caido, nonce mismatch), el usuario ve "firma invalida" cuando el problema es la infra. SIEMPRE distinguir errores de auth de errores de infraestructura.
- **`z.merge()` throwing en Zod 4.4.0** — `.merge()` ahora lanza si el receiver tiene `.refine()`. Si dependias de merge con refinements, cambiar a `.extend()` o `.safeExtend()`. (Detectado: Zod v4.4.0 changelog, [#5856](https://github.com/colinhacks/zod/pull/5856))
- **`catch()` silent en Zod v4.4.0-4.4.2** — `.catch()` y `.prefault()` saltaban validacion cuando keys ausentes. Corregido en v4.4.3 (#5939). Si habias workarounds para este bug, removerlos. (Zod v4.4.3, [#5939](https://github.com/colinhacks/zod/pull/5939))

> Verificado: 2026-11-17 — Zod 4.6.7 latest (https://github.com/colinhacks/zod/releases/tag/v4.6.7), viem 2.58.0 latest (https://github.com/wevm/viem/releases/tag/viem%402.58.0). viem 2.57.0 sin breaking changes (minor aditivo): parseSiweMessage fix (SIWE), waitForTransactionReceipt timeout isolation (worker). Zod con lazy error maps ya documentado; 4.6.6 añade bounds de array/set/map antes de parsear elementos (https://github.com/colinhacks/zod/releases/tag/v4.6.6).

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
