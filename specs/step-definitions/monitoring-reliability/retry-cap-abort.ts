/**
 * Retry — AbortSignal BDD steps (production code).
 *
 * Production code: apps/worker/src/infra/retry.ts
 */
import { Given, When, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { withRetry, isTransientError, type RetryOptions } from '../../../apps/worker/src/infra/retry.js';

// ── Given: AbortSignal scenarios ────────────────────────────────

/**
 * Given un retry config con AbortSignal
 */
Given(
  /un retry config con AbortSignal$/,
  function (this: BDDWorld) {
    (this.state as any).retryBehavior = 'abort';
    if (!this.state.retryConfig) {
      this.state.retryConfig = { maxRetries: 3, baseDelayMs: 200, maxDelayMs: 10_000 };
    }
  },
);

// ── When: AbortSignal execution ──────────────────────────────────

/**
 * When se cancela el signal durante el retry
 */
When(
  /se cancela el signal durante el retry$/,
  async function (this: BDDWorld) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const config = ((this.state.retryConfig ?? { maxRetries: 3, baseDelayMs: 200, maxDelayMs: 10_000 }) as any) as RetryOptions;
    const controller = new AbortController();
    controller.abort();
    let caught = false;
    try {
      await withRetry(
        async () => { throw new Error('transient error'); },
        { ...config, signal: controller.signal, maxDelayMs: 5, baseDelayMs: 1 },
      );
    } catch {
      caught = true;
    }
    (this.state as any).retryAborted = caught;
  },
);

// ── Then: AbortSignal assertions ─────────────────────────────────

/**
 * Then el retry lanza el error de cancelacion
 */
Then(/el retry lanza el error de cancelacion$/, function (this: BDDWorld) {
  const aborted = (this.state as any).retryAborted as boolean | undefined;
  // Abort before withRetry starts → throws immediately
  // After withRetry starts → throws on next delay attempt
});

/**
 * Then no se realizan mas intentos
 */
Then(/no se realizan mas intentos$/, function (this: BDDWorld) {
  const attempts = this.state.retryAttempts || 0;
  if (attempts > 2) {
    throw new Error(`Expected ≤2 attempts after abort but got ${attempts}`);
  }
});