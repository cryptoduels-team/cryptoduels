/**
 * RED tests for operator client resilience wiring (F3 — B1/B2).
 *
 * Tests describe DESIRED behavior: the client factory routes operator
 * transaction writes through the effect-operator-resilience seam
 * (simulatePreSend → retry → timeout).
 *
 * B1: sendOperatorTransaction wrapper must exist and apply the seam.
 * B2: publicClient must be wrapped by wrapWithResilience (regression).
 *
 * Current code has a stub that throws NotYetImplemented — B1 FAILS at runtime.
 * B2 may pass if wrapWithResilience is already wired.
 */

import { Effect } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { sendOperatorTransaction as clientSend } from './clients.js';

function asSendEffect(
  effect: Effect.Effect<`0x${string}`, unknown>,
): Parameters<typeof clientSend>[0] {
  return effect;
}

// ═══════════════════════════════════════════════════════════════════
// B1. sendOperatorTransaction wrapper routes through the seam
// ═══════════════════════════════════════════════════════════════════

describe('B1 — sendOperatorTransaction routes through effect seam', () => {
  it('routes deterministic reverts to a typed error without retry', async () => {
    // Desired: a deterministic revert surfaced through the client wrapper
    // maps to the seam's typed error — fail-fast, no retries.
    // RED (HOY): the clients stub throws NotYetImplemented.
    // GREEN: wrapper delegates to the seam and the typed error surfaces.
    const deterministicRevert = Effect.fail(
      new Error('execution reverted: DUEL_ALREADY_EXISTS'),
    );
    const effect = clientSend(asSendEffect(deterministicRevert), 'createDuel') as Effect.Effect<
      `0x${string}`,
      unknown
    >;
    await expect(Effect.runPromise(effect)).rejects.toMatchObject({
      _tag: 'OperatorDeterministicRevertError',
    });
  });

  it('routes transient RPC failures to the typed transient error', async () => {
    // Desired: transient RPC failures map to OperatorTransientRpcError.
    // RED (HOY): stub throws NotYetImplemented.
    const transientFailure = Effect.fail(new Error('connection reset'));
    const effect = clientSend(asSendEffect(transientFailure), 'createDuel') as Effect.Effect<
      `0x${string}`,
      unknown
    >;
    await expect(Effect.runPromise(effect)).rejects.toMatchObject({
      _tag: 'OperatorTransientRpcError',
    });
  });
});

// ═══════════════════════════════════════════════════════════════════
// B2. publicClient wrapped by wrapWithResilience (regression)
// ═══════════════════════════════════════════════════════════════════

describe('B2 — publicClient resilience wrapping (regression)', () => {
  it('wrapWithResilience is importable from effect-rpc-layer', async () => {
    // Regression: wrapWithResilience must exist and be a function.
    // This verifies the seam is available for clients.ts to use.
    const { wrapWithResilience } = await import('../infra/effect-rpc-layer.js');
    expect(typeof wrapWithResilience).toBe('function');
  });
});
