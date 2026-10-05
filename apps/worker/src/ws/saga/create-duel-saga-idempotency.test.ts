/**
 * Unit tests for the idempotency module's eviction path: when the in-memory
 * dedup set crosses MAX_EVENT_KEYS, the eviction must warn (it silently
 * re-opens the dedup window for evicted keys) and keep the set bounded.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger.js', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
  WideEvent: class {
    add() {
      return this;
    }
    info() {}
    warn() {}
    error() {}
  },
}));

import { logger } from '../../logger.js';
import {
  isAlreadyProcessed,
  markProcessed,
  resetProcessedEventKeys,
} from './create-duel-saga-idempotency.js';

describe('markProcessed eviction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetProcessedEventKeys();
  });

  it('warns and evicts the earliest half when the set crosses the cap', async () => {
    const warnSpy = vi.mocked(logger.warn);
    const CAP = 10_000;

    // Cross the cap: eviction triggers when size BEFORE add exceeds CAP,
    // i.e. on the (CAP+2)-th insert.
    for (let i = 0; i <= CAP + 1; i++) {
      await markProcessed(`evt:${i}`);
    }

    expect(warnSpy).toHaveBeenCalledWith(
      'saga:dedup:evicted',
      expect.objectContaining({ cap: CAP }),
    );
  });

  it('evicts old keys when crossing the cap and retains recent ones', async () => {
    for (let i = 0; i <= 10_500; i++) {
      await markProcessed(`evt:${i}`);
    }

    // evt:0 was among the earliest — evicted during the first cap-crossing
    await expect(isAlreadyProcessed('evt:0')).resolves.toBe(false);

    // evt:10500 was the last inserted — well after eviction, so still retained
    await expect(isAlreadyProcessed('evt:10500')).resolves.toBe(true);
  });
});
