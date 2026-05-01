/**
 * Regression test for engram #738 P1 #3 — RedisMock listener cleanup contract.
 *
 * Documenta el contrato que TODO archivo de test que use `ioredis-mock` en
 * `apps/worker/src/matchmaking/` debe cumplir: cada `new RedisMock()` creado
 * en `beforeEach` debe ser balanceado con un `redis.disconnect()` en `afterEach`.
 *
 * ── Contexto del bug (root cause) ────────────────────────────────────────
 * `ioredis-mock` cachea un único contexto compartido por `${host}:${port}/${db}`
 * en `node_modules/ioredis-mock/lib/index.js` (línea 6029, `contextMap`).
 *
 * Cada instancia `new RedisMock()` con configuración por defecto comparte el
 * mismo `context.modifiedKeyEvents` (un `EventEmitter`) y registra UN listener
 * adicional en `'modified'` durante el constructor (línea 6155).
 *
 * Sin `disconnect()` en `afterEach`, los listeners se acumulan entre tests.
 * Cuando se superan los 10 listeners (default de Node), el runtime emite
 * `MaxListenersExceededWarning` a nivel de proceso, contaminando la salida
 * del suite y enmascarando warnings reales.
 *
 * ── Solución contractual ─────────────────────────────────────────────────
 * `disconnect()` invoca `context.modifiedKeyEvents.off('modified', ...)` en la
 * línea 6204, liberando el listener. Cumplir el patrón
 *
 *   beforeEach -> new RedisMock()
 *   afterEach  -> redis.disconnect()
 *
 * mantiene el conteo de listeners acotado y elimina el warning.
 *
 * ── Detección sin acoplamiento a internals ───────────────────────────────
 * Usamos `process.on('warning', ...)` (API estable desde Node 6) en lugar de
 * inspeccionar el `EventEmitter` interno de `ioredis-mock`. Esto desacopla el
 * test de cambios futuros en la implementación del mock.
 */

import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Número de instancias > maxListeners default (10) para forzar el warning si
// el cleanup contractual no se aplicara. Mantenemos margen sobre el umbral.
const INSTANCE_COUNT = 12;

describe('RedisMock listener cleanup contract', () => {
  // Node emits an `Error` instance (typically the internal `Warning` subclass)
  // for `'warning'` events. We only read `.name`, so `Error` is sufficient.
  // Note: TypeScript 6.0 removed the `NodeJS.ProcessWarning` global namespace
  // member that previously typed this signature.
  let warnings: Error[];
  let warningHandler: (warning: Error) => void;

  beforeEach(() => {
    warnings = [];
    warningHandler = (warning) => {
      warnings.push(warning);
    };
    process.on('warning', warningHandler);
  });

  afterEach(() => {
    process.removeListener('warning', warningHandler);
  });

  it('does NOT emit MaxListenersExceededWarning when 12 RedisMocks are instantiated and disconnected', async () => {
    // Replicar el patrón de los archivos afectados (redis-queue.test.ts,
    // redis-queue-grace.test.ts, queue-equivalence.test.ts) cuando aplican el
    // cleanup correcto: instanciar y luego desconectar cada mock.
    for (let i = 0; i < INSTANCE_COUNT; i++) {
      const redis = new RedisMock() as unknown as Redis;
      // `disconnect()` es síncrono en ioredis-mock, pero await es seguro
      // (await sobre un valor no-Promise es no-op) y mantiene el código
      // simétrico al cleanup recomendado en `afterEach` de los archivos reales.
      await redis.disconnect();
    }

    // Flush the nextTick queue: process.emitWarning is async (uses nextTick).
    // Without this, warnings emitted during the loop may not reach the handler
    // before the assertion runs, causing false-pass.
    await new Promise<void>((resolve) => setImmediate(resolve));

    const maxListenerWarnings = warnings.filter(
      (warning) => warning.name === 'MaxListenersExceededWarning',
    );

    expect(maxListenerWarnings).toHaveLength(0);
  });
});
