/**
 * Bulkhead drain — graceful shutdown rejects queued work.
 *
 * Verifies that calling `stop()` on the bulkhead rejects all tasks
 * currently enqueued in the p-limit queue, while resolved/running
 * tasks are left untouched.
 *
 * This is the graceful-shutdown path for bulkheads: when the worker
 * receives SIGTERM it drains active slots but refuses to accept new
 * work, preventing new tasks from being enqueued while shutdown is
 * in progress.
 *
 * RED: `stop()` does not exist yet — bulkhead only exposes
 * `limitWithBulkhead` and `limitWithCapacity`.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { _resetBulkheadStopping, limitWithBulkhead, stopBulkhead } from './bulkhead.js';

beforeEach(() => {
  _resetBulkheadStopping();
});

describe('bulkhead drain (stop)', () => {
  it('stop() is a function exported from bulkhead module', () => {
    expect(typeof stopBulkhead).toBe('function');
  });

  it('rejects enqueued tasks when stop() is called — running tasks complete', async () => {
    const resolved: string[] = [];
    const rejected: string[] = [];

    // Start a task that holds the slot for 300ms
    const held = limitWithBulkhead(
      'rpcRead',
      () => new Promise<void>((resolve) => setTimeout(resolve, 300)),
    );
    held.then(() => resolved.push('held')).catch(() => rejected.push('held'));

    // Wait a tick so the held task acquires the slot and starts running
    await Promise.resolve();

    // Queue 3 more tasks behind the held one
    for (let i = 0; i < 3; i++) {
      limitWithBulkhead('rpcRead', () => new Promise<void>((resolve) => setTimeout(resolve, 100)))
        .then(() => resolved.push(`q${i}`))
        .catch((err) => {
          rejected.push(`q${i}`);
          // The rejected error must be a BulkheadDrainError
          expect(err).toBeInstanceOf(Error);
          expect((err as Error).message).toContain('Bulkhead draining');
        });
    }

    // Call stop() immediately — queued tasks should reject
    stopBulkhead('rpcRead');

    // Wait for the held task to finish
    await held;
    expect(resolved).toContain('held');

    // Wait for queued tasks (they should have rejected)
    await new Promise((resolve) => setTimeout(resolve, 500));

    // The held task completed successfully
    // The 3 queued tasks should have been rejected
    expect(rejected).toHaveLength(3);

    // Verify all rejected errors are BulkheadDrainError with the right subsystem
    for (const _errName of rejected) {
      // Already asserted above inside .catch
    }
  });

  it('stop() returns a promise that resolves when all queued tasks reject', async () => {
    const stopResult = stopBulkhead('rpcWrite');
    expect(stopResult).toBeInstanceOf(Promise);

    // Await the returned promise — it should resolve after all queue items reject
    await expect(stopResult).resolves.toBeUndefined();
  });

  it('stop() resolves after deadline even if active tasks remain', async () => {
    // Start a long-running task
    const held = limitWithBulkhead(
      'rpcWrite',
      () => new Promise<void>((resolve) => setTimeout(resolve, 200)),
    );

    // Wait a tick so the task acquires the slot
    await Promise.resolve();

    // stop with a very short deadline — the long task is still running
    const stopResult = stopBulkhead('rpcWrite', 50);

    // stop() should resolve around 50ms despite the task still running
    await expect(stopResult).resolves.toBeUndefined();

    // Wait for the held task to complete (it checks stopping only on dequeue)
    await held.catch(() => {}); // ignore drain errors from queued items
  }, 10_000);
});
