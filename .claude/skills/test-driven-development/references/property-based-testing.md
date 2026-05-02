# Property-Based Testing con fast-check

> Verificado: 2026-05-01 (fast-check 4.7.0 — 2026-04-18)
> Stack CryptoDuels: Vitest 4.1.5 + `@fast-check/vitest`

## Overview

Property tests generan cientos de inputs aleatorios y verifican invariantes que deben cumplirse para TODOS. **Complementan** TDD example-based, no lo reemplazan.

```
RED:    Failing example test (input específico → output específico)
GREEN:  Implementación mínima pasa
GREEN+: Property test — confirma la regla general
        Si la property falla → encontraste un bug que examples no veían
REFACTOR: Property tests sobreviven al refactor si los invariantes se mantienen
```

## Versiones (2026-05)

| Pkg | Versión actual | Cambios relevantes |
|---|---|---|
| `fast-check` | **4.7.0** (2026-04-18) | Unicode property escapes en `stringMatching`, `fc.json()` reversible |
| `fast-check` | **4.0.0** (2025-03) | Major: dates incluyen invalid por defecto; objects pueden no tener prototype; smarter defaults |
| `@fast-check/vitest` | **0.1.6+** | Compat con fast-check 4.x |
| Node mínimo | **14.x** | (recomendado 20+ por Vitest 4) |

### Breaking changes 3.x → 4.x relevantes

- `Arbitrary.prototype.noBias` deprecated → use `fc.noBias(arb)` standalone
- Default behavior de `fc.date()` ahora incluye invalid dates → si no las quieres, configurar explícito
- Default behavior de `fc.object()` puede generar objetos sin prototype → ajustar si tu código asume prototype chain

Migration path: actualizar a último 3.x → resolver deprecations → saltar a 4.x.

## Setup en CryptoDuels (worker / packages)

```bash
cd apps/worker && pnpm add -D fast-check @fast-check/vitest
```

```typescript
// vitest.config.ts ya está con pool:forks — no requiere cambios
import { test, fc } from '@fast-check/vitest';

test.prop([fc.bigUintN(256)])('seed siempre produce ganador válido', (seed) => {
  const players = ['0xAAA', '0xBBB'] as const;
  const winner = interpretCoinFlip(seed, players);
  expect(players).toContain(winner);
});
```

## When Property > Example

| Property tests | Example tests |
|---|---|
| Pure functions con input space grande (BigInt seeds) | Named business scenarios |
| Structural guarantees (winner siempre es uno de los players) | Happy path / error path docs |
| Encoding/decoding roundtrips (`parseUnits` ∘ `formatUnits` = id) | Integration sequencing |
| Edge case discovery automático | Stakeholder sign-off |

## Targets de alto valor en CryptoDuels

| Function | Property | Por qué |
|---|---|---|
| `interpretResult(seed, players)` | Winner siempre es uno de los 2 players | Bug = fondos a address aleatoria |
| Fee math `(2 * entry * bps) / 10000` | Fee nunca > pot total | Bug = fees mayores que el premio |
| `MatchmakingQueue.tryMatch` | Nunca produce (A, A) self-match | Bug = jugador juega contra sí mismo |
| VRF seed → result | Mismo seed → mismo resultado (determinismo) | Bug = resoluciones inconsistentes |
| `parseUnits(formatUnits(x, 6), 6)` | Identity para todo BigInt válido | Bug = pérdida de precisión USDC |
| `inDuel` toggle | Después de cancel, jugador puede entrar a otro duelo | Bug = jugador queda bloqueado |

## Patrones avanzados

### Race condition detection (async)

```typescript
test.prop([fc.scheduler()])('matchmaking no produce duplicados con concurrencia', async (s) => {
  const queue = new MatchmakingQueue();
  await s.scheduleSequence([
    () => queue.add('0xAAA'),
    () => queue.add('0xBBB'),
    () => queue.tryMatch(),
    () => queue.tryMatch(),
  ]).task;
  expect(queue.size()).toBe(0);
});
```

### Model-based testing (state machines)

Para `DuelStateManager`: definir un modelo simple del state esperado y comparar contra la implementación real bajo cualquier secuencia de comandos.

### Shrinking — el superpoder

Cuando un property test falla, fast-check **shrinks** el input al ejemplo mínimo. Ejemplo real: empieza con array de 2000 elementos, falla 526 shrinks después con un array de 2 elementos. Ese array de 2 es tu repro mínimo.

## Best Practices (2026)

1. **Start simple**: pure functions, propiedades claras. Mutable/stateful = flaky.
2. **Properties concisas**: difíciles de entender = difíciles de debuggear cuando fallan.
3. **Edge cases intencionales**: usa `fc.pre(...)` para excluir inputs inválidos, NO para tapar bugs.
4. **Combina con example-based**: property tests dan amplitud, examples dan documentación.
5. **CI integration**: property tests deben correr en CI con seed fijo (`seed: 42`) para reproducibilidad.
6. **Performance**: balancea `numRuns` (default 100) vs tiempo CI. 1000 runs en critical paths, 100 en el resto.

## Anti-patterns

- Property test que solo prueba "no throws" → mide nada útil, define una propiedad real
- Filtrar 99% de inputs con `fc.pre` → la arbitrary está mal diseñada, refactoriza
- Property tests sin shrinking visible al fallar → algo en el setup bloquea shrinking, revisa
- Acoplar property test a randomness no-determinista (Date.now, Math.random fuera de fc) → flake garantizado

## CryptoDuels: dónde añadir PRIMERO

1. **Game resolvers** (`apps/worker/src/games/*/resolver.ts`) — winner property + determinism
2. **`packages/shared/money.ts`** — parseUnits/formatUnits roundtrip
3. **`apps/worker/src/matchmaking/queue.ts`** — no self-match, no duplicados
4. **Contratos** — ver skill `contract-invariant-testing` (Foundry/Echidna preferred sobre fast-check para Solidity)

## Fuentes

- [fast-check 4.7.0 release notes](https://fast-check.dev/blog/2026/04/18/whats-new-in-fast-check-4-7-0)
- [fast-check 4.0.0 release](https://fast-check.dev/blog/2025/03/10/whats-new-in-fast-check-4-0-0/)
- [Migration 3.x → 4.x](https://github.com/dubzzz/fast-check/blob/main/website/docs/migration/from-3.x-to-4.x.md)
- [fast-check official docs](https://fast-check.dev/)
