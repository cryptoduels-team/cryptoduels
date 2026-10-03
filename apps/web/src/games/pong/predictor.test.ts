import {
  FIELD_HEIGHT,
  interpolatePaddle,
  PADDLE_HEIGHT,
} from '@cryptoduels/shared/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/games/pong/types';
import { describe, expect, it } from 'vitest';
import {
  createPredictor,
  getLocalPaddleY,
  integrateLocalPaddle,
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
  it('records the intent WITHOUT teleporting the paddle (server-glide parity)', () => {
    // Regression: the predictor used to snap localPaddleY to the raw target
    // instantly. The server glides the paddle at MAX_PADDLE_SPEED via
    // interpolatePaddle, so an instant visual paddle outruns the physical one
    // and the ball appears to pass through it (production report). The
    // prediction must run the SAME simulation as the server (Gaffer on
    // Games): record the intent, glide in integrateLocalPaddle.
    const state = createPredictor(250);
    const seq = onLocalInput(state, 350, 0);

    expect(seq).toBe(1);
    expect(state.buffer).toHaveLength(1);
    expect(state.buffer[0]?.targetY).toBe(350);
    expect(state.lastTargetY).toBe(350);
    expect(state.localPaddleY).toBe(250); // unchanged — no teleport
  });

  it('clamps targetY to valid paddle range', () => {
    const state = createPredictor(250);
    onLocalInput(state, -100, 0);

    const minY = PADDLE_HEIGHT / 2;
    expect(state.buffer[0]?.targetY).toBe(minY);
    expect(state.lastTargetY).toBe(minY);
    expect(state.localPaddleY).toBe(250); // no teleport on input
  });

  it('clamps targetY to max paddle position', () => {
    const state = createPredictor(250);
    onLocalInput(state, FIELD_HEIGHT + 200, 0);

    const maxY = FIELD_HEIGHT - PADDLE_HEIGHT / 2;
    expect(state.buffer[0]?.targetY).toBe(maxY);
    expect(state.lastTargetY).toBe(maxY);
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

describe('integrateLocalPaddle', () => {
  it('glides toward the latest target at the server speed clamp (16 ms frame)', () => {
    const state = createPredictor(250);
    onLocalInput(state, 350, 0);

    integrateLocalPaddle(state, 16);
    // Same math the server runs: interpolatePaddle(250, 350, 16)
    expect(state.localPaddleY).toBe(interpolatePaddle(250, 350, 16));
  });

  it('reaches the target and stops (no overshoot, idempotent at target)', () => {
    const state = createPredictor(250);
    onLocalInput(state, 350, 0);

    for (let i = 0; i < 200; i++) integrateLocalPaddle(state, 16);
    expect(state.localPaddleY).toBe(350);

    const settled = state.localPaddleY;
    integrateLocalPaddle(state, 16);
    expect(state.localPaddleY).toBe(settled);
  });

  it('glides DOWNWARD too (negative direction, symmetric clamp)', () => {
    const state = createPredictor(250);
    onLocalInput(state, 150, 0);

    integrateLocalPaddle(state, 16);
    expect(state.localPaddleY).toBe(interpolatePaddle(250, 150, 16));
  });

  it('after reconcile anchors at the server Y, glides toward the unacked target (replay)', () => {
    const state = createPredictor(250);
    onLocalInput(state, 400, 0); // seq 1, unacked
    const snap = makeSnapshot(0, 0, 300, 250); // server paddle at 300
    reconcile(state, snap, 'left');
    expect(state.localPaddleY).toBe(300); // authoritative anchor

    integrateLocalPaddle(state, 16);
    expect(state.localPaddleY).toBe(interpolatePaddle(300, 400, 16));
  });
});

describe('reconcile', () => {
  it('drops acked entries and ANCHORS localPaddleY to the server position (not the target)', () => {
    // Regression: the predictor used to snap to the raw unacked target here
    // as well — same visual-outruns-physical defect as onLocalInput.
    const state = createPredictor(250);
    onLocalInput(state, 100, 0); // seq 1
    onLocalInput(state, 150, 1); // seq 2
    onLocalInput(state, 300, 2); // seq 3
    onLocalInput(state, 350, 3); // seq 4

    const snap = makeSnapshot(2, 0, 200, 250); // p1 acked seq 2, server paddle at 200
    const newY = reconcile(state, snap, 'left');

    expect(state.buffer).toHaveLength(2); // seqs 3 and 4 remain
    expect(state.buffer[0]?.seq).toBe(3);
    expect(newY).toBe(200); // server-authoritative anchor
    expect(state.localPaddleY).toBe(200);
    expect(state.lastAckedSeq).toBe(2);
    expect(state.snapshot).toBe(snap);
  });

  it('clears buffer and adopts the snapshot Y when ackSeq exceeds all sent (ackSeq > nextSeq)', () => {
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
    expect(newY).toBe(230); // server anchor, even with unacked inputs
    expect(state.localPaddleY).toBe(230);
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
  it('returns current localPaddleY (input records intent, does not teleport)', () => {
    const state = createPredictor(300);
    expect(getLocalPaddleY(state)).toBe(300);

    onLocalInput(state, 400, 0);
    expect(getLocalPaddleY(state)).toBe(300); // intent recorded, position unchanged

    integrateLocalPaddle(state, 16);
    expect(getLocalPaddleY(state)).toBe(interpolatePaddle(300, 400, 16));
  });
});
