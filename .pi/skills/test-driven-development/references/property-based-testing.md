# Property-Based Testing con fast-check

> Verificado: 2026-11-17 (fast-check 4.10.2 — 2026-09-19, repo `^4.10.2` en worker/web y `^4.10.1` en contracts; `@fast-check/vitest` 0.5.0 — Vitest 5 compatible)
> Stack CryptoDuels: Vitest 5.1.0 + `@fast-check/vitest` 0.5.0. Gate: `pnpm --filter worker test:property`.

## Overview

Property tests generan cientos de inputs aleatorios y verifican invariantes que deben cumplirse para TODOS. **Complementan** TDD example-based, no lo reemplazan.

```
RED:    Failing example test (input específico → output específico)
GREEN:  Implementación mínima pasa
GREEN+: Property test — confirma la regla general
        Si la property falla → encontraste un bug que examples no veían
REFACTOR: Property tests sobreviven al refactor si los invariantes se mantienen
```

## Versiones (2026-11)

| Pkg | Versión actual | Cambios relevantes |
|---|---|---|
| `fast-check` | **4.10.2** (2026-09-19) | Sin breaking sobre 4.10.0 |
| `fast-check` | **4.10.0** (2026-09-11) | **Plugin API** + deprecaciones antes de v5: métodos de ciclo de vida, `timeout` como parámetro, `reporter`/`asyncReporter` y parámetros que ahora cubren plugins ([CHANGELOG](https://github.com/dubzzz/fast-check/blob/main/packages/fast-check/CHANGELOG.md#4100)). No es breaking; el PBT nuevo se escribe con plugins (`beforeEach`, `afterEach`, `timeout`) |
| `fast-check` | **4.9.0** (2026-07-08) | `entityGraph` shrinkable, `chainUntil` arbitrary, `stringMatching` equiprobable fix |
| `fast-check` | **4.8.0** (2026-05-11) | `chainUntil` — arbitrary para chaining iterativo en loops |
| `fast-check` | **4.7.0** (2026-04-18) | Unicode property escapes en `stringMatching`, `fc.json()` reversible |
| `fast-check` | **4.6.0** (2026-03-08) | `stringMatching` `maxLength` support, `Random::next(n)` deprecated |
| `fast-check` | **4.0.0** (2025-03) | Major: dates incluyen invalid por defecto; objects pueden no tener prototype; smarter defaults |
| `@fast-check/vitest` | **0.5.0** | Vitest 5 compatible, `test.each` support, plugin API |
| Node mínimo | **22** | (Stryker 10.1 requiere Node 22+, fast-check compatible) |

### Breaking changes 3.x → 4.x relevantes

- `Arbitrary.prototype.noBias` deprecated → use `fc.noBias(arb)` standalone
- Default behavior de `fc.date()` ahora incluye invalid dates → si no las quieres, configurar explícito
- Default behavior de `fc.object()` puede generar objetos sin prototype → ajustar si tu código asume prototype chain
- `Random::next(n)` y `Random::nextInt()` deprecated (v4.6.0)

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

## Arbitraries canónicos CryptoDuels

```typescript
// USDC amount: 6 decimals, min 0, max 1M USDC
// fc.bigInt acepta {min, max} — ambos inclusive, signed pero min 0n = efectivamente unsigned
const usdcAmount = fc.bigInt({ min: 0n, max: 1_000_000n * 10n ** 6n });

// Ethereum address — hexaString genera sin prefijo, map añade "0x"
const ethAddress = fc.hexaString({ minLength: 40, maxLength: 40 })
  .map(s => `0x${s}` as `0x${string}`);

// VRF seed — 256-bit unsigned, sin signo
const vrfSeed = fc.bigUintN(256);

// Entry fee dentro de los tiers (1-100 USDC)
const entryFee = fc.bigInt({ min: 1_000_000n, max: 100_000_000n });

// Game state graph — player actions → state transitions (shrinkable, v4.9.0)
// Útil para model-based testing de duel lifecycle
const stateGraph = fc.entityGraph({
  nodes: [
    fc.constant('playerA'),
    fc.constant('playerB'),
  ],
  edges: fc.array(fc.tuple(fc.string(), fc.string())),
});

// Iterative chaining — simula secuencias de acciones en loop
// Ej: simular N turnos de un juego donde cada turno depende del anterior
const gameTurns = fc.chainUntil(
  (state) => fc.record({ action: fc.oneof(fc.constant('higher'), fc.constant('lower')), state }),
  (seq) => seq.length >= 10,
);
```

**Por qué estas y no otras:**
- `fc.bigInt({min, max})` para amounts: shrinking funciona mejor que `fc.bigUintN` cuando falla porque usa bounds relativos, no amplitud de bits.
- `fc.hexaString` sin `fc.string`: los caracteres hex son el invariante de una address, no la longitud de un string arbitrario.
- `fc.bigUintN(256)` para seeds: las seeds VRF son exactamente 256 bits, no bounded por valor sino por amplitud.

**No usar `fc.nat()` para amounts USDC**: `fc.nat()` es JS `number` (max 2^31), no BigInt — las cantidades USDC con 6 decimals pueden superar Number.MAX_SAFE_INTEGER para valores de alta precisión.

## When Property > Example

> El argumento no es una estadística: es que un example test solo cubre los inputs que alguien pensó (§"Tests que no pueden fallar"). PBT cubre el espacio que nadie pensó, y `fast-check` lo reduce a un contraejemplo mínimo.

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

- [fast-check 4.9.0 release notes (GitHub)](https://github.com/dubzzz/fast-check/releases/tag/v4.9.0)
- [fast-check 4.8.0 release notes (GitHub)](https://github.com/dubzzz/fast-check/releases/tag/v4.8.0)
- [fast-check 4.7.0 release notes](https://fast-check.dev/blog/2026/04/18/whats-new-in-fast-check-4-7-0)
- [fast-check 4.0.0 release](https://fast-check.dev/blog/2025/03/10/whats-new-in-fast-check-4-0-0/)
- [Migration 3.x → 4.x](https://github.com/dubzzz/fast-check/blob/main/website/docs/migration/from-3.x-to-4.x.md)
- [fast-check official docs](https://fast-check.dev/)
