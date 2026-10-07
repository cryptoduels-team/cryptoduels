/**
 * Tests for the VRF Request Lifecycle Machine (XState v5 — increment 1).
 *
 * Deterministic, event-driven: no fake timers needed because TIMEOUT is an
 * explicit event that carries `nowMs` for guard computation.
 *
 * Uses createVrfRequestActor factory (not direct createActor) because
 * XState v5's setup().createMachine() has a Windows-specific quirk where
 * createActor(machine, { input }) send() does not trigger transitions while
 * the factory-wrapped path works correctly.
 */

import { describe, expect, it } from 'vitest';
import { createVrfRequestActor, type VrfRequestInput } from './vrf-request-machine.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const VALID_REQUEST_ID =
  '0xabcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789' as `0x${string}`;
const ZERO_REQUEST_ID =
  '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;

// ---------------------------------------------------------------------------
// Happy path: REQUESTED → PENDING_CALLBACK → FULFILLED
// ---------------------------------------------------------------------------

describe('happy path', () => {
  it('transitions REQUESTED → PENDING_CALLBACK → FULFILLED via createActor', () => {
    const actor = createVrfRequestActor(makeInput());

    expect(actor.getSnapshot().value).toBe('REQUESTED');
    expect(actor.getSnapshot().context.duelId).toBe(1n);

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');
    expect(actor.getSnapshot().context.requestId).toBe(VALID_REQUEST_ID);

    actor.send({ type: 'CALLBACK_RECEIVED', seed: 42n });
    expect(actor.getSnapshot().value).toBe('FULFILLED');
    expect(actor.getSnapshot().context.seed).toBe(42n);

    actor.stop();
  });
});

// ---------------------------------------------------------------------------
// Guard: zero-address requestId rejected — stays REQUESTED
// ---------------------------------------------------------------------------

describe('guard: requestIdValid', () => {
  it('rejects zero-address requestId — stays REQUESTED', () => {
    const actor = createVrfRequestActor(makeInput());

    actor.send({ type: 'REQUEST_SENT', requestId: ZERO_REQUEST_ID });

    expect(actor.getSnapshot().value).toBe('REQUESTED');
    expect(actor.getSnapshot().context.requestId).toBe(null);

    actor.stop();
  });

  it('accepts non-zero requestId — transitions to PENDING_CALLBACK', () => {
    const actor = createVrfRequestActor(makeInput());

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');
    expect(actor.getSnapshot().context.requestId).toBe(VALID_REQUEST_ID);

    actor.stop();
  });
});

// ---------------------------------------------------------------------------
// Guard: duelStillActive
// ---------------------------------------------------------------------------
// CANCELLED is allowed through — on-chain resolution overrides local
// cancel (late VRF callback means the duel actually resolved).
// Only RESOLVED blocks the callback (already fulfilled by this callback).

describe('guard: duelStillActive', () => {
  it('CALLBACK_RECEIVED with CANCELLED status DOES reach FULFILLED', () => {
    // On-chain resolution overrides local cancel — the side-effect
    // (resolveDuel) overrides CANCELLED → RESOLVED.
    const actor = createVrfRequestActor(makeInput({ duelStatus: 'CANCELLED' }));

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');

    actor.send({ type: 'CALLBACK_RECEIVED', seed: 99n });
    expect(actor.getSnapshot().value).toBe('FULFILLED');
    expect(actor.getSnapshot().context.seed).toBe(99n);

    actor.stop();
  });

  it('CALLBACK_RECEIVED with VRF_PENDING status DOES reach FULFILLED', () => {
    // Real cutover flow: the worker duel is VRF_PENDING while awaiting the
    // on-chain callback, so the guard must treat it as still-active.
    const actor = createVrfRequestActor(makeInput({ duelStatus: 'VRF_PENDING' }));

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'CALLBACK_RECEIVED', seed: 123n });

    expect(actor.getSnapshot().value).toBe('FULFILLED');
    expect(actor.getSnapshot().context.seed).toBe(123n);

    actor.stop();
  });

  it('CALLBACK_RECEIVED with RESOLVED status does NOT reach FULFILLED', () => {
    const actor = createVrfRequestActor(makeInput({ duelStatus: 'RESOLVED' }));

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'CALLBACK_RECEIVED', seed: 1n });

    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');

    actor.stop();
  });
});

// ---------------------------------------------------------------------------
// TIMEOUT from PENDING_CALLBACK
// ---------------------------------------------------------------------------

describe('TIMEOUT transitions', () => {
  it('TIMEOUT with elapsed > limit reaches TIMED_OUT', () => {
    const actor = createVrfRequestActor({
      duelId: 1n,
      vrfTimeoutMs: 5_000,
      requestedAtMs: 100,
    });

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');

    actor.send({ type: 'TIMEOUT', nowMs: 6_001 });
    expect(actor.getSnapshot().value).toBe('TIMED_OUT');

    actor.stop();
  });

  it('TIMEOUT with elapsed <= limit does NOT transition', () => {
    const actor = createVrfRequestActor({
      duelId: 1n,
      vrfTimeoutMs: 5_000,
      requestedAtMs: 100,
    });

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');

    // elapsed = 5000, not > 5000 → no transition
    actor.send({ type: 'TIMEOUT', nowMs: 5_100 });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');

    actor.stop();
  });
});

// ---------------------------------------------------------------------------
// Terminal states: events are no-ops
// ---------------------------------------------------------------------------

describe('terminal states: events are no-ops', () => {
  it('events on FULFILLED are no-ops', () => {
    const actor = createVrfRequestActor(makeInput());

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'CALLBACK_RECEIVED', seed: 1n });
    expect(actor.getSnapshot().value).toBe('FULFILLED');

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'CALLBACK_RECEIVED', seed: 2n });
    actor.send({ type: 'TIMEOUT', nowMs: 9999 });
    expect(actor.getSnapshot().value).toBe('FULFILLED');

    actor.stop();
  });

  it('events on TIMED_OUT are no-ops', () => {
    const actor = createVrfRequestActor({
      duelId: 1n,
      vrfTimeoutMs: 1_000,
      requestedAtMs: 0,
    });

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'TIMEOUT', nowMs: 5_000 });
    expect(actor.getSnapshot().value).toBe('TIMED_OUT');

    actor.send({ type: 'CALLBACK_RECEIVED', seed: 1n });
    actor.send({ type: 'TIMEOUT', nowMs: 10_000 });
    expect(actor.getSnapshot().value).toBe('TIMED_OUT');

    actor.stop();
  });
});

// ---------------------------------------------------------------------------
// Snapshot: full state sequence
// ---------------------------------------------------------------------------

describe('state sequence snapshot', () => {
  it('captures the full state progression', () => {
    const actor = createVrfRequestActor(makeInput());

    // Capture initial state manually (subscribe fires after start())
    const states: string[] = [actor.getSnapshot().value];
    const sub = actor.subscribe((snap) => {
      // XState v5 snapshot value is a string literal union;
      // cast to string to satisfy TypeScript's strict inference.
      states.push(snap.value as string);
    });

    actor.send({ type: 'REQUEST_SENT', requestId: VALID_REQUEST_ID });
    actor.send({ type: 'CALLBACK_RECEIVED', seed: 7n });

    sub.unsubscribe();
    actor.stop();

    expect(states).toEqual(['REQUESTED', 'PENDING_CALLBACK', 'FULFILLED']);
  });
});

// ---------------------------------------------------------------------------
// createVrfRequestActor factory
// ---------------------------------------------------------------------------

describe('createVrfRequestActor factory', () => {
  it('creates a started actor with default timeout 30s', () => {
    const actor = createVrfRequestActor({ duelId: 42n });
    expect(actor.getSnapshot().value).toBe('REQUESTED');
    expect(actor.getSnapshot().context.duelId).toBe(42n);
    expect(actor.getSnapshot().context.vrfTimeoutMs).toBe(30_000);
    actor.stop();
  });

  it('accepts custom vrfTimeoutMs', () => {
    const actor = createVrfRequestActor({ duelId: 42n, vrfTimeoutMs: 10_000 });
    expect(actor.getSnapshot().context.vrfTimeoutMs).toBe(10_000);
    actor.stop();
  });

  it('accepts custom duelStatus', () => {
    const actor = createVrfRequestActor({
      duelId: 42n,
      duelStatus: 'VRF_PENDING',
    });
    expect(actor.getSnapshot().context.duelStatus).toBe('VRF_PENDING');
    actor.stop();
  });

  it('STATUS_CHANGED updates the status the guard reads', () => {
    const actor = createVrfRequestActor(makeInput({ duelStatus: 'ACTIVE' }));
    actor.start();
    actor.send({ type: 'REQUEST_SENT', requestId: `0x${'01'.repeat(32)}` as `0x${string}` });
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');

    actor.send({ type: 'STATUS_CHANGED', status: 'CANCELLED' });

    expect(actor.getSnapshot().context.duelStatus).toBe('CANCELLED');
    actor.stop();
  });

  it('a duel that ended after the request was sent refuses a late callback', () => {
    const actor = createVrfRequestActor(makeInput({ duelStatus: 'ACTIVE' }));
    actor.start();
    actor.send({ type: 'REQUEST_SENT', requestId: `0x${'01'.repeat(32)}` as `0x${string}` });
    actor.send({ type: 'STATUS_CHANGED', status: 'RESOLVED' });

    actor.send({ type: 'CALLBACK_RECEIVED', seed: 42n });

    // The guard must read the live value: a duel that already ended is never
    // fulfilled by a callback that arrives late.
    expect(actor.getSnapshot().value).toBe('PENDING_CALLBACK');
    actor.stop();
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeInput(overrides?: Partial<VrfRequestInput>): VrfRequestInput {
  return {
    duelId: 1n,
    vrfTimeoutMs: 5_000,
    duelStatus: 'ACTIVE',
    requestedAtMs: 0,
    ...overrides,
  };
}
