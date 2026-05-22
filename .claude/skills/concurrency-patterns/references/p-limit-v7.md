# p-limit v7 — API Completa y Patrones CryptoDuels

Referenciado desde `SKILL.md` §7. Versión mínima: **7.3.0** (Feb 2026). Requiere Node.js ≥20.

---

## Cambios de API respecto a v6

| Feature | v6 | v7 |
|---|---|---|
| Inicialización | `pLimit(8)` | `pLimit({ concurrency: 8 })` o `pLimit(8)` (ambos válidos) |
| `.map()` helper | No existe | `limit.map(iterable, mapper)` |
| `clearQueue` | `limit.clearQueue()` | `limit.clearQueue({ rejectOnClear: true })` (v7.3.0) |
| `activeCount` timing | Incrementa al enqueuar | Incrementa cuando la task **arranca** (más intuitivo) |
| Módulo | CJS + ESM | **Solo ESM** — require `"type": "module"` o `.mjs` |

**Migración desde v6**: `pLimit(8)` sigue funcionando. El cambio a options object es opcional pero recomendado para legibilidad.

---

## Inicialización

```typescript
import pLimit from 'p-limit';

// Estilo v7 — recomendado
const txLimit = pLimit({ concurrency: 8 });

// Estilo v6 — sigue funcionando
const readLimit = pLimit(20);
```

---

## `.map()` — Shorthand para arrays/iterables

Equivale a `Promise.all(Array.from(iterable, (item, index) => limit(fn, item, index)))`.

```typescript
// Antes (v6 style)
const results = await Promise.all(
  pendingDuels.map(duel => txLimit(() => submitCreateDuel(duel)))
);

// Ahora (v7 style) — mismo resultado, menos boilerplate
const results = await txLimit.map(pendingDuels, duel => submitCreateDuel(duel));

// Acepta cualquier iterable (array, Set, generator, etc.)
const balances = await readLimit.map(new Set(addresses), async addr => {
  const bal = await vault.read.balanceOf([addr]);
  return [addr, bal] as const;
});
```

---

## `rejectOnClear` — Graceful Shutdown de Operator-TX

Cuando llega SIGTERM, las operator-tx pendientes en la cola deben rechazarse limpiamente
en vez de quedar colgadas indefinidamente.

```typescript
// apps/worker/src/operator/bounded-sender.ts
import pLimit from 'p-limit';
import type { ShutdownController } from '../lifecycle/shutdown.js';

const txLimit = pLimit({ concurrency: 8 });

export function setupTxLimitShutdown(shutdown: ShutdownController): void {
  shutdown.signal.addEventListener('abort', () => {
    // Rejects all queued (not yet started) operator-tx with AbortError.
    // Tasks already running complete normally (idempotency keys protect against double-spend).
    txLimit.clearQueue({ rejectOnClear: true });
  }, { once: true });
}

// Caller recibe AbortError para tasks pendientes — puede loguear y continuar shutdown
export async function submitDuelsBounded(
  submissions: DuelSubmission[],
  submit: (s: DuelSubmission) => Promise<TxResult>,
): Promise<{ ok: TxResult[]; failed: Array<{ submission: DuelSubmission; error: unknown }> }> {
  const results = await Promise.allSettled(
    txLimit.map(submissions, s => submit(s))
  );

  const ok: TxResult[] = [];
  const failed: Array<{ submission: DuelSubmission; error: unknown }> = [];

  results.forEach((result, i) => {
    if (result.status === 'fulfilled') ok.push(result.value);
    else failed.push({ submission: submissions[i], error: result.reason });
  });

  return { ok, failed };
}
```

---

## Deadlock — Llamada recursiva con el mismo limiter

```typescript
// MAL — deadlock: las inner tasks nunca arrancan porque la concurrencia está agotada
const limit = pLimit({ concurrency: 2 });

async function processItem(item: Item) {
  return limit(async () => {
    const sub = await fetchSubItems(item);
    // ❌ sub.map llama al MISMO limit — si concurrency=2 y ambos slots están ocupados,
    // las inner tasks nunca arrancan → deadlock
    return Promise.all(sub.map(s => limit(() => processSubItem(s))));
  });
}

// BIEN — limiter separado para sub-tasks
const outerLimit = pLimit({ concurrency: 2 });
const innerLimit = pLimit({ concurrency: 10 });

async function processItemFixed(item: Item) {
  return outerLimit(async () => {
    const sub = await fetchSubItems(item);
    return Promise.all(sub.map(s => innerLimit(() => processSubItem(s))));
  });
}
```

---

## Observabilidad

```typescript
// Monitorear la cola en tiempo real
logger.info({
  action: 'tx_queue_status',
  active: txLimit.activeCount,    // Tasks corriendo ahora
  pending: txLimit.pendingCount,  // Tasks en cola, esperando slot
  timestamp: new Date().toISOString(),
}, 'Operator TX queue status');

// Alertar si la cola crece demasiado (backpressure)
if (txLimit.pendingCount > 50) {
  logger.warn({ action: 'tx_queue_backpressure', pending: txLimit.pendingCount }, 'TX queue backing up');
}
```

---

## Notas de compatibilidad

- **Solo ESM**: añadir `"type": "module"` en `package.json` o usar `.mjs`. Para proyectos CJS usar `await import('p-limit')` dinámico o mantenerse en v6.
- **Node.js ≥20**: v7.0.0 sube el mínimo desde 18 a 20.
- **`activeCount` timing change**: en v7, `activeCount` sube cuando la task **realmente empieza** (no al enqueuar). Esto rompe tests que asumían el comportamiento v6 — ajustar si hay assertions sobre `activeCount` en mid-queue.
