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

- **TC39 throw expressions** (Stage 1): permite `throw` en posicion de expresion (`x ?? throw new Error(...)`). No esta en TS 6 ni en V8 mainline.
- **TC39 try operator / Result** (Stage 1, propuesta de Arthur Fiorette): `const result = try expr()` produciria `{ ok, value | error }` nativo. Lejano — implementarlo en userland con neverthrow es lo correcto hoy.
