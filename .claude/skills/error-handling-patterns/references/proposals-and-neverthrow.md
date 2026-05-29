# TC39 proposals + neverthrow detail

Material de referencia: propuestas ECMAScript futuras y comparativa neverthrow vs try/catch.

## Result types — neverthrow (alternativa al try/catch)

Para flujos con muchos pasos que pueden fallar (ej. matchmaking → mutex → createDuel → notify), `neverthrow` reduce el ruido de try/catch encadenado.

`safeTry` con generators emula el `?` operator de Rust:

```typescript
import { safeTry, ok, err, ResultAsync } from 'neverthrow'

async function processMatch(match: PendingMatch): Promise<Result<DuelId, MatchError>> {
    return safeTry(async function* () {
        const lock = yield* await acquirePlayerLock(match.player1, match.player2)
        const tier = yield* validateTier(match.tier)
        const duelId = yield* await createDuelOnChain(match, tier)
        yield* await notifyPlayers(duelId, match)
        return ok(duelId)
    })
}
```

**Cuando usar neverthrow vs try/catch nativo**:

| Caso | Usar |
|------|------|
| Flujo lineal con 2-3 pasos, errores simples | try/catch nativo |
| Pipeline de 5+ pasos, errores tipados, propagacion frecuente | `safeTry` + Result |
| Boundary HTTP/WS handler (capa final) | try/catch (necesitas mapear a respuesta) |
| Logica de dominio pura con resultado esperado de fallo | Result type |

**No mezclar paradigmas en la misma capa** — elegir uno por modulo. El proyecto actualmente usa try/catch + custom errors. Migrar a Result solo si la deuda de try/catch encadenado lo justifica.

## Horizonte ECMAScript (no usar todavia)

- **TC39 throw expressions** (Stage 2, estancado desde hace años): permite `throw` en posicion de expresion (`x ?? throw new Error(...)`). Última actividad: TC39 Feb 2024. Sin avance a Stage 3. No en TS 6 ni V8 mainline.
- **TC39 try operator / Result** (Stage 0 — pre-Stage 1): `const result = try expr()` produciría `{ ok, value | error }` nativo. Repo aún externo a la org `tc39` — ni Stage 1 formal. Lejano — neverthrow v8.2.0 sigue siendo lo correcto en userland.
- **TC39 Error Stack Accessor** (Stage 2.7, marzo 2026): estandariza `Error.prototype.stack` como accessor (getter/setter). Muy implementado en V8/JSC/SpiderMonkey pero sin spec formal hasta ahora. Impacto práctico: cuando llegue a Stage 4, `error.stack` tendrá comportamiento garantizado entre runtimes. Por ahora, no cambiar nada — solo evitar depender de su formato exacto.
- **TC39 Error code property** (Stage 1, marzo 2026): exploración temprana de añadir un campo `code` estándar a los objetos `Error`. Relevante: el proyecto ya usa `error.code` en `DuelError` — cuando avance a Stage 3+, revisar si la implementación es compatible.

## Result type en WS handlers (CryptoDuels Worker)

Patrón para handlers WS con múltiples pasos fallibles. La lógica de dominio devuelve `Result`; el boundary WS convierte a mensaje de red.

```typescript
import { Ok, Err, type Result } from 'neverthrow'

// Dominio: devuelve Result tipado
// Nota: createDuelOnChainResult es un wrapper del viem call que puede revertir;
// la versión que lanza está en references/viem-error-walking.md
async function processJoinDuel(
    playerId: Address,
    tierId: bigint,
): Promise<Result<DuelId, DuelError>> {
    const lock = await acquirePlayerLock(playerId)
    if (lock.isErr()) return lock

    const duel = await createDuelOnChainResult(playerId, tierId)
    if (duel.isErr()) return duel

    return Ok(duel.value)
}

// Boundary WS handler: convierte Result → mensaje de red
ws.on('message', async (raw) => {
    const msg = JSON.parse(raw.toString())
    const result = await processJoinDuel(player.address, msg.tierId)
    if (result.isErr()) {
        return ws.send(JSON.stringify({
            type: 'error',
            code: result.error.code,
            message: result.error.message,
        }))
    }
    ws.send(JSON.stringify({ type: 'duel_joined', duelId: result.value.toString() }))
})
```

**Regla**: el boundary HTTP/WS siempre usa try/catch (necesita mapear a respuesta de red). La lógica de dominio interior puede usar Result para pipelines con 4+ pasos.

