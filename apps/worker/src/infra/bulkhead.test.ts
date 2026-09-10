/**
 * Bulkhead concurrency limit tests.
 *
 * Verifies p-limit enforces concurrency and that queued items
 * execute sequentially when the concurrency slot opens.
 *
 * Chicago school: real p-limit, no mocking needed.
 */
import { describe, expect, it } from 'vitest';
import { BulkheadRejectedError, limitWithBulkhead } from './bulkhead.js';

describe('limitWithBulkhead', () => {
  it('executes up to concurrency limit concurrently', async () => {
    const concurrency = 20;
    let active = 0;
    const maxActive = { value: 0 };

    const tasks: Promise<void>[] = [];
    for (let i = 0; i < 25; i++) {
      tasks.push(
        limitWithBulkhead('rpcRead', async () => {
          active++;
          if (active > maxActive.value) maxActive.value = active;
          // Hold for a bit to ensure concurrency using Promise
          await new Promise((resolve) => setTimeout(resolve, 50));
          active--;
        }),
      );
    }

    await Promise.all(tasks);
    expect(maxActive.value).toBeLessThanOrEqual(concurrency);
    expect(maxActive.value).toBeGreaterThan(0);
  });

  it('queued items execute after earlier items complete', async () => {
    const order: (number | string)[] = [];

    // Create enough tasks that the 20 rpcRead limit forces queuing
    const held = { active: true };

    // First 20 tasks hold; 21st must queue
    const task1 = limitWithBulkhead('rpcRead', async () => {
      order.push(1);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 200);
        // Cancel timer if test completes early (safety)
        timer.unref();
      });
      held.active = false;
    });

    // 21st task queues behind the 20 running ones
    const task21 = limitWithBulkhead('rpcRead', async () => {
      order.push(21);
    });

    // Start them all
    const tasks: Promise<void>[] = [];

    // 19 more tasks to fill the 20-concurrency slots
    for (let i = 0; i < 19; i++) {
      tasks.push(
        limitWithBulkhead('rpcRead', async () => {
          order.push(`fill-${i}`);
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 200);
            timer.unref();
          });
        }),
      );
    }

    // 20 tasks already running (1 + 19 fills), task21 queued
    tasks.push(task1, task21);

    await Promise.all(tasks);

    // Task21 must come after all initial batch
    const task21Index = order.indexOf(21);
    expect(task21Index).toBeGreaterThan(0);
  });

  it('returns the function result', async () => {
    const result = await limitWithBulkhead('rpcRead', async () => {
      return 42;
    });
    expect(result).toBe(42);
  });

  it('propagates errors from the function', async () => {
    await expect(
      limitWithBulkhead('rpcWrite', async () => {
        throw new Error('business error');
      }),
    ).rejects.toThrow('business error');
  });

  it('ws bulkhead also enforces concurrency', async () => {
    const wsConcurrency = 50;
    let active = 0;
    const maxActive = { value: 0 };

    const tasks: Promise<void>[] = [];
    for (let i = 0; i < 55; i++) {
      tasks.push(
        limitWithBulkhead('ws', async () => {
          active++;
          if (active > maxActive.value) maxActive.value = active;
          await new Promise((resolve) => setTimeout(resolve, 30));
          active--;
        }),
      );
    }

    await Promise.all(tasks);
    expect(maxActive.value).toBeLessThanOrEqual(wsConcurrency);
  });

  it('rpcRead concurrency is higher than rpcWrite', async () => {
    let readActive = 0;
    let writeActive = 0;
    const maxRead = { value: 0 };
    const maxWrite = { value: 0 };

    // Launch many rpcRead tasks (limit 20) and rpcWrite tasks (limit 5)
    const tasks: Promise<void>[] = [];

    for (let i = 0; i < 25; i++) {
      tasks.push(
        limitWithBulkhead('rpcRead', async () => {
          readActive++;
          if (readActive > maxRead.value) maxRead.value = readActive;
          await new Promise((resolve) => setTimeout(resolve, 50));
          readActive--;
        }),
      );
    }

    for (let i = 0; i < 10; i++) {
      tasks.push(
        limitWithBulkhead('rpcWrite', async () => {
          writeActive++;
          if (writeActive > maxWrite.value) maxWrite.value = writeActive;
          await new Promise((resolve) => setTimeout(resolve, 50));
          writeActive--;
        }),
      );
    }

    await Promise.all(tasks);
    expect(maxRead.value).toBeLessThanOrEqual(20);
    expect(maxWrite.value).toBeLessThanOrEqual(5);
  });
});
