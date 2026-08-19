import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDuelActor, createDuelMachine, DuelLifecycleState } from './duel-actor.js';

describe('createDuelMachine', () => {
  it('creates a machine definition', () => {
    const machine = createDuelMachine();
    expect(machine).toBeDefined();
  });

  it('machine has initial state IDLE', () => {
    const actor = createDuelActor();
    actor.start();
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.IDLE);
    actor.stop();
  });
});

describe('createDuelActor', () => {
  let actor: ReturnType<typeof createDuelActor>;

  beforeEach(() => {
    actor = createDuelActor();
    actor.start();
  });

  afterEach(() => {
    actor.stop();
  });

  it('starts in IDLE state', () => {
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.IDLE);
  });

  it('transitions to MATCHED when MATCH_FOUND is sent', () => {
    actor.send({ type: 'MATCH_FOUND' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.MATCHED);
  });

  it('transitions MATCHED → DEPOSITED_BOTH on BOTH_DEPOSITED', () => {
    actor.send({ type: 'MATCH_FOUND' });
    actor.send({ type: 'BOTH_DEPOSITED' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.DEPOSITED_BOTH);
  });

  it('transitions DEPOSITED_BOTH → ACTIVE on START_DUEL', () => {
    actor.send({ type: 'MATCH_FOUND' });
    actor.send({ type: 'BOTH_DEPOSITED' });
    actor.send({ type: 'START_DUEL' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.ACTIVE);
  });

  it('transitions ACTIVE → VRF_PENDING on REQUEST_VRF', () => {
    actor.send({ type: 'MATCH_FOUND' });
    actor.send({ type: 'BOTH_DEPOSITED' });
    actor.send({ type: 'START_DUEL' });
    actor.send({ type: 'REQUEST_VRF' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.VRF_PENDING);
  });

  it('transitions VRF_PENDING → RESOLVED on VRF_FULFILLED', () => {
    actor.send({ type: 'MATCH_FOUND' });
    actor.send({ type: 'BOTH_DEPOSITED' });
    actor.send({ type: 'START_DUEL' });
    actor.send({ type: 'REQUEST_VRF' });
    actor.send({ type: 'VRF_FULFILLED' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.RESOLVED);
  });

  it('transitions RESOLVED → CLAIMED on CLAIM_PRIZE', () => {
    actor.send({ type: 'MATCH_FOUND' });
    actor.send({ type: 'BOTH_DEPOSITED' });
    actor.send({ type: 'START_DUEL' });
    actor.send({ type: 'REQUEST_VRF' });
    actor.send({ type: 'VRF_FULFILLED' });
    actor.send({ type: 'CLAIM_PRIZE' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.CLAIMED);
  });

  it('full lifecycle: IDLE → MATCHED → DEPOSITED → ACTIVE → VRF → RESOLVED → CLAIMED', () => {
    actor.send({ type: 'MATCH_FOUND' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.MATCHED);

    actor.send({ type: 'BOTH_DEPOSITED' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.DEPOSITED_BOTH);

    actor.send({ type: 'START_DUEL' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.ACTIVE);

    actor.send({ type: 'REQUEST_VRF' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.VRF_PENDING);

    actor.send({ type: 'VRF_FULFILLED' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.RESOLVED);

    actor.send({ type: 'CLAIM_PRIZE' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.CLAIMED);
  });

  it('does not transition IDLE → ACTIVE (invalid event ignored)', () => {
    actor.send({ type: 'START_DUEL' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.IDLE);
  });

  it('transitions MATCHED → CANCELLED on CANCEL', () => {
    actor.send({ type: 'MATCH_FOUND' });
    actor.send({ type: 'CANCEL' });
    expect(actor.getSnapshot().value).toBe(DuelLifecycleState.CANCELLED);
  });

  it('subscribes to state changes', () => {
    const states: string[] = [];
    const subscription = actor.subscribe((snapshot) => {
      states.push(snapshot.value);
    });

    actor.send({ type: 'MATCH_FOUND' });
    actor.send({ type: 'BOTH_DEPOSITED' });

    expect(states).toContain(DuelLifecycleState.MATCHED);
    expect(states).toContain(DuelLifecycleState.DEPOSITED_BOTH);

    subscription.unsubscribe();
  });

  it('returns a stable actor reference', () => {
    const actor2 = createDuelActor();
    actor2.start();
    expect(actor2).not.toBe(actor);
    expect(actor2.getSnapshot().value).toBe(DuelLifecycleState.IDLE);
    actor2.stop();
  });
});
