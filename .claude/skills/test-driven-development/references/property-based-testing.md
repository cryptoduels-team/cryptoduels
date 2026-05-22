# Property-Based Testing con fast-check

> Verificado: 2026-05-22 (fast-check 4.7.0 — 2026-04-18, última versión con release notes; 4.8.0 publicada en npm ~2026-05-16 sin blog/changelog oficial — no verificada)
> Stack CryptoDuels: Vitest 4.1+ + `@fast-check/vitest`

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
| `fast-check` | **4.7.0** (2026-04-18) | Unicode property escapes en `stringMatching`, `fc.json()` reversible con unmapper `JSON.parse` |
| `fast-check` | **4.0.0** (2025-03) | Major: dates incluyen invalid por defecto; objects pueden no tener prototype; smarter defaults |
| `@fast-check/vitest` | **0.4.1** (~2026-05-07) | Soporte Vitest 4.x (≥0.2.3), integración nativa de `beforeEach`/`afterEach` en predicados |
| Node mínimo | **14.x** | (recomendado 20+ por Vitest 4) |

> **Nota 4.8.0**: publicada en npm ~2026-05-16 sin blog ni changelog oficial. No usar como versión de referencia hasta que aparezca release notes en fast-check.dev/blog.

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
```

**Por qué estas y no otras:**
- `fc.bigInt({min, max})` para amounts: shrinking funciona mejor que `fc.bigUintN` cuando falla porque usa bounds relativos, no amplitud de bits.
- `fc.hexaString` sin `fc.string`: los caracteres hex son el invariante de una address, no la longitud de un string arbitrario.
- `fc.bigUintN(256)` para seeds: las seeds VRF son exactamente 256 bits, no bounded por valor sino por amplitud.

**No usar `fc.nat()` para amounts USDC**: `fc.nat()` es JS `number` (max 2^31), no BigInt — las cantidades USDC con 6 decimals pueden superar Number.MAX_SAFE_INTEGER para valores de alta precisión.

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

### Model-based testing con `fc.commands`

`fc.commands` genera secuencias arbitrarias de comandos (operaciones) contra un sistema real y un modelo simplificado en paralelo. Cada comando define:
- `check(model)` — precondición: ¿puede ejecutarse este comando en este estado?
- `run(model, real)` — ejecuta en ambos y aserta que coinciden

**API** (fuente: [fast-check.dev/docs/advanced/model-based-testing](https://fast-check.dev/docs/advanced/model-based-testing/)):
```typescript
fc.commands(commandArbs: Arbitrary<Command<Model, Real>>[], constraints?)
```
El shrinker sólo considera los comandos que **realmente se ejecutaron**, lo que da un contraejemplo mínimo muy útil.

**Ejemplo CryptoDuels — `MatchmakingQueue`**:
```typescript
type QueueModel = { players: string[] };
type QueueReal  = MatchmakingQueue;

class AddPlayerCommand implements fc.Command<QueueModel, QueueReal> {
  constructor(readonly playerId: string) {}
  check(m: QueueModel) { return !m.players.includes(this.playerId); }
  run(m: QueueModel, r: QueueReal) {
    r.add(this.playerId);
    m.players.push(this.playerId);
    // Invariante: real.size() === modelo.players.length
    expect(r.size()).toBe(m.players.length);
  }
  toString() { return `Add(${this.playerId})`; }
}

class TryMatchCommand implements fc.Command<QueueModel, QueueReal> {
  check(m: QueueModel) { return m.players.length >= 2; }
  run(m: QueueModel, r: QueueReal) {
    const match = r.tryMatch();
    const [p1, p2] = m.players.splice(0, 2);
    // Invariante: nunca (A, A) self-match
    expect(match?.player1).not.toBe(match?.player2);
    expect([p1, p2]).toContain(match?.player1);
    expect([p1, p2]).toContain(match?.player2);
  }
  toString() { return 'TryMatch()'; }
}

test.prop([
  fc.commands(
    [
      fc.hexaString({ minLength: 40, maxLength: 40 }).map(s => new AddPlayerCommand(`0x${s}`)),
      fc.constant(new TryMatchCommand()),
    ],
    { maxCommands: 50 }
  )
])('MatchmakingQueue cumple invariantes bajo cualquier secuencia', (cmds) => {
  const model: QueueModel = { players: [] };
  const real = new MatchmakingQueue();
  fc.modelRun(() => ({ model, real }), cmds);
});
```

Para replay de fallos, `fc.commands` requiere `{ replayPath }` además del `{ seed, path }` estándar — Vitest mostrará ambos en el error.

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
- [Model-Based Testing docs](https://fast-check.dev/docs/advanced/model-based-testing/)
- [fc.commands API reference](https://fast-check.dev/api-reference/functions/commands.html)
- [fast-check official docs](https://fast-check.dev/)
