/**
 * VRF Request Lifecycle Machine — XState v5 (increment 1)
 *
 * Purpose: model the off-chain VRF request lifecycle as a typed XState v5
 * state machine.  This is a standalone, injectable actor — NOT wired into
 * production flows yet (see README.md and the VRF_USE_XSTATE flag in
 * env-validator.ts).  The cutover of creator / reaper / pendingVrf is
 * tracked in a later PR.
 *
 * States: REQUESTED → PENDING_CALLBACK → FULFILLED / TIMED_OUT
 * Guards: requestIdValid · duelStillActive · callbackTimedOut
 *
 * Determinism: guards are pure boolean functions with zero I/O.  The
 * callbackTimedOut guard uses an injectable clock (a `nowMs` field on the
 * TIMEOUT event) rather than calling `Date.now()` directly.  The skill's
 * reference guards call `Date.now()` inside the guard — that works in
 * production but breaks test determinism.  An injectable clock is the
 * minimal change that preserves guard purity while enabling snapshot-testing
 * per tick without fake-timers.  The event carries a `nowMs` optional field
 * so callers (and tests) can supply the current time.
 *
 * Purity contract — the actor must never perform I/O:
 *
 * The machine is a decision-making layer only.  It does NOT read the duel
 * store, subscribe to blockchain events, or call any side-effect function.
 * Duel status is injected via the `STATUS_CHANGED` event so the `duelStillActive`
 * guard always operates on a value the caller controls.  This keeps the actor
 * testable (no ambient state) and isolates the machine from the caller's
 * data layer.
 *
 * XState v5 context initialisation note:
 *
 * In XState v5 the `setup().createMachine()` pattern bakes context defaults
 * into the machine at creation time and `createActor(machine, { context })`
 * does NOT override them.  The workaround is to use `context` as a function
 * that reads the actor's `input` from the initialisation wrapper
 * (`init.input`).  The factory below passes the desired context fields via
 * `{ input }` and the machine extracts them on creation.
 */

import { assign, createActor, setup } from 'xstate';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Zero-address bytes32 (Solidity `bytes32(0)`). */
const ZERO_BYTES32 =
  '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`;

export type VrfRequestState = 'REQUESTED' | 'PENDING_CALLBACK' | 'FULFILLED' | 'TIMED_OUT';

/**
 * Lifecycle events for one VRF request.
 *
 * `TIMEOUT` requires `nowMs`: the reaper watches blocks and derives it from
 * `block.timestamp` (hex -> bigint -> ms).  Block time is the authoritative
 * clock for the VRF window, and there is no safe default (0 yields a negative
 * delta that silently prevents expiry).
 *
 * `STATUS_CHANGED` injects the duel's live status so the machine can evaluate
 * the `duelStillActive` guard.  The actor never reads the store directly —
 * doing so would make it stateful and untestable, because the guard needs a
 * current value and any subscription to ambient state breaks the purity
 * contract.
 */
export type VrfRequestEvent =
  | { type: 'REQUEST_SENT'; requestId: `0x${string}` }
  | { type: 'CALLBACK_RECEIVED'; seed: bigint; nowMs?: number }
  | { type: 'TIMEOUT'; nowMs: number }
  | { type: 'STATUS_CHANGED'; status: VrfRequestContext['duelStatus'] };

/**
 * Typed context for the VRF request lifecycle machine.
 * Mirrors how state.ts tracks pendingVrf today:
 * - duelId → links to the WorkerDuel
 * - requestId → bytes32 returned by vrfCoordinator.requestRandomWords()
 * - requestedAtMs → wall-clock for timeout calculation (injectable)
 * - vrfTimeoutMs → configured timeout window
 * - duelStatus → current on-chain / worker status of the duel (double-check)
 * - seed → the fulfilled random seed (null until CALLBACK_RECEIVED)
 */
export interface VrfRequestContext {
  duelId: bigint;
  requestId: `0x${string}` | null;
  requestedAtMs: number;
  vrfTimeoutMs: number;
  duelStatus: 'ACTIVE' | 'VRF_PENDING' | 'RESOLVED' | 'CANCELLED';
  seed: bigint | null;
}

/**
 * Input passed to createActor to initialise the machine context.
 * Accessor receives an init wrapper { input, self, spawn } in XState v5;
 * the actor's raw input is at `init.input`.
 */
export interface VrfRequestInput {
  duelId: bigint;
  vrfTimeoutMs?: number;
  duelStatus?: 'ACTIVE' | 'VRF_PENDING' | 'RESOLVED' | 'CANCELLED';
  requestedAtMs?: number;
}

// ---------------------------------------------------------------------------
// Guard functions (pure — zero I/O, zero logging)
// ---------------------------------------------------------------------------

/** XState v5 guard receives { context, event } destructured. */
type GuardFn = (input: { context: VrfRequestContext; event: VrfRequestEvent }) => boolean;

/**
 * requestIdValid — not the zero hash.
 * At REQUESTED → PENDING_CALLBACK the requestId lives in the event
 * (context assignment via assignRequestId).  Aligns with spec guard:
 * requestId !== null && requestId !== bytes32(0).
 */
const requestIdValid: GuardFn = ({ event }) => {
  if (event.type !== 'REQUEST_SENT') return false;
  return event.requestId !== ZERO_BYTES32;
};

/**
 * duelStillActive — duel has not been fulfilled by this callback.
 *
 * ACTIVE / VRF_PENDING: clearly in-flight.
 * CANCELLED: allowed through — the side-effect (resolveDuel) overrides
 *   CANCELLED → RESOLVED because on-chain state is authoritative
 *   (late VRF callback means the duel actually resolved).
 * RESOLVED: cannot be re-fulfilled — this callback was already processed.
 *
 * Mirrors the legacy guard: the only status that blocks is RESOLVED.
 */
const duelStillActive: GuardFn = ({ context }) => {
  return context.duelStatus !== 'RESOLVED';
};

/**
 * callbackTimedOut — elapsed > vrfTimeoutMs.
 *
 * `nowMs` is required on TIMEOUT events (type-level guarantee): the reaper
 * supplies block-derived time at cutover, and a missing clock (0 default)
 * produces a negative delta that silently prevents expiry.
 */
const callbackTimedOut: GuardFn = ({ context, event }) => {
  if (event.type !== 'TIMEOUT') return false;
  // Now required: event.nowMs is guaranteed by the type.
  return event.nowMs - context.requestedAtMs > context.vrfTimeoutMs;
};

// ---------------------------------------------------------------------------
// Context factory (XState v5: receives init wrapper, reads init.input)
// ---------------------------------------------------------------------------

/**
 * Build the initial context from actor input.
 * In XState v5 `setup().createMachine()`, the context function receives an
 * initialisation wrapper with { input, self, spawn }. XState exports the
 * exact shape as `ContextFactory` (xstate ≥5.19 types.d.ts) — the structurally
 * identical local mirror below keeps the import surface to `{ input }`, the
 * only member this factory reads, so a future xstate type change that narrows
 * ContextFactory cannot silently widen what we depend on.
 */
interface ActorInitInput {
  input?: VrfRequestInput;
}

function buildContext(init: ActorInitInput): VrfRequestContext {
  const input = init.input ?? ({} as VrfRequestInput);
  return {
    duelId: input.duelId ?? 0n,
    requestId: null,
    requestedAtMs: input.requestedAtMs ?? 0,
    vrfTimeoutMs: input.vrfTimeoutMs ?? 30_000,
    duelStatus: input.duelStatus ?? 'ACTIVE',
    seed: null,
  };
}

// ---------------------------------------------------------------------------
// Machine definition
// ---------------------------------------------------------------------------

const vrfRequestMachine = setup({
  types: {} as {
    context: VrfRequestContext;
    events: VrfRequestEvent;
    // The actor input is declared here so the context factory's wrapper is
    // typed as { input: VrfRequestInput; ... } by XState itself — buildContext
    // then needs no local mirror or `any` (R1 KG-D).
    input: VrfRequestInput;
  },
  guards: {
    requestIdValid,
    duelStillActive,
    callbackTimedOut,
  },
  actions: {
    /** Assign requestId into context on REQUEST_SENT. */
    assignRequestId: assign(({ event }) => {
      if (event.type === 'REQUEST_SENT') {
        return { requestId: event.requestId };
      }
      return {};
    }),
    /** Assign seed into context on CALLBACK_RECEIVED. */
    assignSeed: assign(({ event }) => {
      if (event.type === 'CALLBACK_RECEIVED') {
        return { seed: event.seed };
      }
      return {};
    }),
    /**
     * Update duelStatus on STATUS_CHANGED.
     *
     * This is the only way the machine learns the duel's current status.
     * External status changes (duel resolved externally, cancelled by reaper,
     * etc.) must be pushed in so the `duelStillActive` guard has a current
     * value.  Without this the machine would either call into the store
     * (breaking purity) or use stale data (incorrect guards).
     */
    assignDuelStatus: assign(({ event }) => {
      if (event.type === 'STATUS_CHANGED') {
        return { duelStatus: event.status };
      }
      return {};
    }),
  },
}).createMachine({
  id: 'vrfRequest',
  initial: 'REQUESTED',
  context: buildContext,
  states: {
    REQUESTED: {
      on: {
        REQUEST_SENT: {
          target: 'PENDING_CALLBACK',
          guard: 'requestIdValid',
          actions: 'assignRequestId',
        },
        STATUS_CHANGED: {
          actions: 'assignDuelStatus',
        },
      },
    },

    PENDING_CALLBACK: {
      on: {
        CALLBACK_RECEIVED: {
          target: 'FULFILLED',
          guard: 'duelStillActive',
          actions: 'assignSeed',
        },
        TIMEOUT: {
          target: 'TIMED_OUT',
          guard: 'callbackTimedOut',
        },
        STATUS_CHANGED: {
          actions: 'assignDuelStatus',
        },
      },
    },

    FULFILLED: {
      type: 'final',
      // No outgoing transitions — terminal.
      // The owning worker should observe the 'done' state and resolve.
      // Unknown events arriving after terminal are silently discarded.
    },

    TIMED_OUT: {
      type: 'final',
      // No outgoing transitions — terminal.
      // The worker may trigger cancelDuel for this duelId (factory callback).
      // Unknown events arriving after terminal are silently discarded.
    },
  },
});

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/** The VRF request lifecycle machine definition. */
export const VrfRequestMachine = vrfRequestMachine;

/**
 * Create a VRF request actor with the given context.
 *
 * @param opts - Context fields.  `vrfTimeoutMs` defaults to 30 000 ms.
 * @returns A started XState actor.  Call `.stop()` when done.
 *
 * @example
 * ```ts
 * const actor = createVrfRequestActor({ duelId: 1n, vrfTimeoutMs: 30_000 });
 * actor.send({ type: 'REQUEST_SENT', requestId: '0xabc...0123' });
 * ```
 */
export function createVrfRequestActor(opts: VrfRequestInput) {
  const actor = createActor(vrfRequestMachine, { input: opts });
  actor.start();
  return actor;
}

/** Type for the actor's snapshot — used by tests for snapshot assertions. */
export type VrfRequestSnapshot = ReturnType<
  ReturnType<typeof createVrfRequestActor>['getSnapshot']
>;
