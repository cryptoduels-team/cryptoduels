import { FIELD_HEIGHT, PADDLE_HEIGHT } from '@cryptoduels/shared/src/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/src/games/pong/types';
import { describe, expect, it } from 'vitest';
import {
  createPredictor,
  getLocalPaddleY,
  onLocalInput,
  RING_CAPACITY,
  reconcile,
} from './predictor';

/** Minimal snapshot factory — only fields used by predictor. */
function makeSnapshot(
  p1Seq: number,
  p2Seq: number,
  p1Y = 250,
  p2Y = 250,
  tick = 1,
): PongStateSnapshot {
  return {
    duelId: 'duel-1',
    tick,
    lastProcessedSequenceNumber: { p1: p1Seq, p2: p2Seq },
    ball: { x: 400, y: 250, vx: 0, vy: 0 },
    p1Y,
    p2Y,
    score: { p1: 0, p2: 0 },
    timeRemainingMs: 60_000,
    serving: false,
  };
}

describe('createPredictor', () => {
  it('returns correct initial state', () => {
    const state = createPredictor(250);
    expect(state.buffer).toHaveLength(0);
    expect(state.nextSeq).toBe(0);
    expect(state.lastAckedSeq).toBe(0);
    expect(state.localPaddleY).toBe(250);
    expect(state.evictionCount).toBe(0);
    expect(state.snapshot).toBeNull();
  });
});

describe('onLocalInput', () => {
  it('accumulates 4 inputs, tracks nextSeq and localPaddleY', () => {
    const state = createPredictor(250);
    onLocalInput(state, 100, 0);
    onLocalInput(state, 200, 1);
    onLocalInput(state, 300, 2);
    const seq = onLocalInput(state, 350, 3);

    expect(seq).toBe(4);
    expect(state.buffer).toHaveLength(4);
    expect(state.nextSeq).toBe(4);
    expect(state.localPaddleY).toBe(350); // clamped 350 is in range
  });

  it('clamps targetY to valid paddle range', () => {
    const state = createPredictor(250);
    onLocalInput(state, -100, 0);

    const minY = PADDLE_HEIGHT / 2;
    expect(state.buffer[0]?.targetY).toBe(minY);
    expect(state.localPaddleY).toBe(minY);
  });

  it('clamps targetY to max paddle position', () => {
    const state = createPredictor(250);
    onLocalInput(state, FIELD_HEIGHT + 200, 0);

    const maxY = FIELD_HEIGHT - PADDLE_HEIGHT / 2;
    expect(state.buffer[0]?.targetY).toBe(maxY);
    expect(state.localPaddleY).toBe(maxY);
  });

  it('evicts oldest on 65th input and increments evictionCount', () => {
    const state = createPredictor(250);

    for (let i = 0; i < RING_CAPACITY + 1; i++) {
      onLocalInput(state, 250, i);
    }

    expect(state.buffer).toHaveLength(RING_CAPACITY);
    expect(state.evictionCount).toBe(1);
    // seq 1 was evicted; oldest remaining is seq 2
    expect(state.buffer[0]?.seq).toBe(2);
  });
});

describe('reconcile', () => {
  it('drops acked entries and sets localPaddleY from last unacked', () => {
    const state = createPredictor(250);
    onLocalInput(state, 100, 0); // seq 1
    onLocalInput(state, 150, 1); // seq 2
    onLocalInput(state, 300, 2); // seq 3
    onLocalInput(state, 350, 3); // seq 4

    const snap = makeSnapshot(2, 0, 200, 250); // p1 acked seq 2
    const newY = reconcile(state, snap, 'left');

    expect(state.buffer).toHaveLength(2); // seqs 3 and 4 remain
    expect(state.buffer[0]?.seq).toBe(3);
    expect(state.buffer[1]?.seq).toBe(4);
    expect(newY).toBe(350); // last unacked targetY clamped
    expect(state.localPaddleY).toBe(350);
    expect(state.lastAckedSeq).toBe(2);
    expect(state.snapshot).toBe(snap);
  });

  it('clears buffer and uses snapshot Y when ackSeq exceeds all sent (ackSeq > nextSeq)', () => {
    const state = createPredictor(250);
    onLocalInput(state, 300, 0); // seq 1
    onLocalInput(state, 310, 1); // seq 2
    onLocalInput(state, 320, 2); // seq 3
    onLocalInput(state, 330, 3); // seq 4
    onLocalInput(state, 340, 4); // seq 5

    const snap = makeSnapshot(100, 0, 180, 250); // ack=100 >> nextSeq=5
    const newY = reconcile(state, snap, 'left');

    expect(state.buffer).toHaveLength(0);
    expect(newY).toBe(180);
    expect(state.localPaddleY).toBe(180);
  });

  it('keeps buffer intact when ackSeq=0 and all inputs have seq>=1', () => {
    const state = createPredictor(250);
    onLocalInput(state, 200, 0); // seq 1
    onLocalInput(state, 210, 1); // seq 2
    onLocalInput(state, 220, 2); // seq 3

    const snap = makeSnapshot(0, 0, 230, 250); // ackSeq=0, none acknowledged
    const newY = reconcile(state, snap, 'left');

    expect(state.buffer).toHaveLength(3); // all 3 kept
    expect(newY).toBe(220); // last input's clamped targetY
    expect(state.localPaddleY).toBe(220);
  });

  it('uses snapshot.p2Y and lastProcessedSequenceNumber.p2 for mySide=right', () => {
    const state = createPredictor(250);
    onLocalInput(state, 300, 0); // seq 1
    onLocalInput(state, 320, 1); // seq 2

    const snap = makeSnapshot(0, 2, 250, 190); // p2 acked seq 2
    const newY = reconcile(state, snap, 'right');

    expect(state.buffer).toHaveLength(0); // both acked
    expect(newY).toBe(190); // snapshot.p2Y
    expect(state.localPaddleY).toBe(190);
  });

  it('returns snapshot Y for empty buffer (no inputs before reconcile)', () => {
    const state = createPredictor(250);
    const snap = makeSnapshot(0, 0, 170, 200);
    const newY = reconcile(state, snap, 'left');

    expect(newY).toBe(170);
    expect(state.localPaddleY).toBe(170);
  });
});

describe('getLocalPaddleY', () => {
  it('returns current localPaddleY', () => {
    const state = createPredictor(300);
    expect(getLocalPaddleY(state)).toBe(300);

    onLocalInput(state, 400, 0);
    expect(getLocalPaddleY(state)).toBe(400);
  });
});
