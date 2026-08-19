/**
 * Regression test for engram #738 P1 #3 — RedisMock listener cleanup contract.
 *
 * Documenta el contrato que TODO archivo de test que usa `mock-redis-store` en
 * `apps/worker/src/matchmaking/` debe cumplir: cada `createMockRedis()` creado
 * en `beforeEach` debe ser balanceado con un `redis.disconnect()` en `afterEach`.
 *
 * ── Contexto del bug (root cause) ────────────────────────────────────────
 * `ioredis-mock` cacheaba un único contexto compartido por `${host}:${port}/${db}`
 * en `node_modules/ioredis-mock/lib/index.js` (línea 6029, `contextMap`).
 *
 * Cada instancia `new RedisMock()` con configuración por defecto compartía el
 * mismo `context.modifiedKeyEvents` (un `EventEmitter`) y registraba UN listener
 * adicional en `'modified'` durante el constructor (línea 6155).
 *
 * Sin `disconnect()` en `afterEach`, los listeners se acumulaban entre tests.
 * Cuando se superaban los 10 listeners (default de Node), el runtime emitía
 * `MaxListenersExceededWarning` a nivel de proceso, contaminando la salida
 * del suite y enmascarando warnings reales.
 *
 * ── Solución contractual ─────────────────────────────────────────────────
 * `disconnect()` libera los listeners registrados, manteniendo
 * el conteo de listeners acotado y eliminando el warning.
 *
 * ── Detección sin acoplamiento a internals ───────────────────────────────
 * Usamos `process.on('warning', ...)` (API estable desde Node 6) en lugar de
 * inspeccionar el `EventEmitter` interno de `ioredis-mock`. Esto desacopla el
 * test de cambios futuros en la implementación del mock.
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMockRedis } from '../testing/mock-redis-store.js';

// Número de instancias > maxListeners default (10) para forzar el warning si
// el cleanup contractual no se aplicara. Mantenemos margen sobre el umbral.
const INSTANCE_COUNT = 12;

describe('mock-redis-store listener cleanup contract', () => {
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

  it('does NOT emit MaxListenersExceededWarning when 12 mocks are instantiated and disconnected', async () => {
    // Replicar el patrón de los archivos afectados (redis-queue.test.ts,
    // redis-queue-grace.test.ts, queue-equivalence.test.ts) cuando aplican el
    // cleanup correcto: instanciar y luego desconectar cada mock.
    for (let i = 0; i < INSTANCE_COUNT; i++) {
      const redis = createMockRedis() as unknown as Redis;
      // `disconnect()` es síncrono en mock-redis-store, pero await es seguro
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
