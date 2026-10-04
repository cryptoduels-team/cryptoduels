import {
  FIELD_HEIGHT,
  interpolatePaddle,
  PADDLE_HEIGHT,
} from '@cryptoduels/shared/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/games/pong/types';
import { describe, expect, it } from 'vitest';
import {
  createPredictor,
  integrateLocalPaddle,
  onLocalInput,
  RECONCILE_SNAP_THRESHOLD,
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

  it('after a desync re-anchor, the glide target re-bases to the server Y (full authoritative reset)', () => {
    // Supersedes the old "glides toward the unacked target (replay)" contract:
    // native review WARNING R3-anchor-target-persistence — keeping the stale
    // unacked intent after a hard anchor re-opens the divergence the anchor
    // just closed (anchor/glide/anchor oscillation under lost inputs).
    // Gaffer (Networked Physics): snap the FULL state to authority. The
    // player's next input re-establishes intent (pointer move or held-key
    // 30 Hz re-dispatch); the unacked buffer entry remains as diagnostic
    // record but no longer drives the glide.
    const state = createPredictor(250);
    onLocalInput(state, 400, 0); // seq 1, unacked
    const snap = makeSnapshot(0, 0, 50, 250); // server 200 away → beyond threshold
    reconcile(state, snap, 'left');
    expect(state.localPaddleY).toBe(50); // hard re-anchor (desync)
    expect(state.lastTargetY).toBe(50); // intent re-based
    expect(state.buffer).toHaveLength(1); // unacked entry kept for diagnostics

    integrateLocalPaddle(state, 16);
    expect(state.localPaddleY).toBe(50); // holds authority — divergence stays closed
  });
});

describe('reconcile', () => {
  it('drops acked entries and keeps the predicted base within the snap threshold', () => {
    // Regression (R4, production report "paddle moves in jerks"): reconcile
    // used to hard-anchor localPaddleY to the (RTT-lagged) server position on
    // EVERY 30 Hz snapshot — a sawtooth of back-jumps. Within the snap
    // threshold the divergence is prediction lead that the shared glide
    // (same speed clamp, same target) closes on its own.
    const state = createPredictor(250);
    onLocalInput(state, 100, 0); // seq 1
    onLocalInput(state, 150, 1); // seq 2
    onLocalInput(state, 300, 2); // seq 3
    onLocalInput(state, 350, 3); // seq 4

    const snap = makeSnapshot(2, 0, 200, 250); // p1 acked seq 2, server paddle at 200
    const newY = reconcile(state, snap, 'left');

    expect(state.buffer).toHaveLength(2); // seqs 3 and 4 remain
    expect(state.buffer[0]?.seq).toBe(3);
    expect(state.localPaddleY).toBe(250); // base untouched — 50 u lead self-heals
    expect(newY).toBe(250); // render continuous — no snap-back
    expect(state.lastAckedSeq).toBe(2);
  });

  it('clears buffer and hard-anchors when divergence exceeds the snap threshold', () => {
    const state = createPredictor(250);
    onLocalInput(state, 300, 0); // seq 1
    onLocalInput(state, 310, 1); // seq 2
    onLocalInput(state, 320, 2); // seq 3
    onLocalInput(state, 330, 3); // seq 4
    onLocalInput(state, 340, 4); // seq 5

    const snap = makeSnapshot(100, 0, 50, 250); // ack=100 >> nextSeq=5, 200 u desync
    const newY = reconcile(state, snap, 'left');

    expect(state.buffer).toHaveLength(0);
    expect(state.localPaddleY).toBe(50); // genuine desync → hard anchor
    expect(newY).toBe(50);
  });

  it('keeps buffer intact when ackSeq=0 and all inputs have seq>=1', () => {
    const state = createPredictor(250);
    onLocalInput(state, 200, 0); // seq 1
    onLocalInput(state, 210, 1); // seq 2
    onLocalInput(state, 220, 2); // seq 3

    const snap = makeSnapshot(0, 0, 230, 250); // ackSeq=0, none acknowledged
    const newY = reconcile(state, snap, 'left');

    expect(state.buffer).toHaveLength(3); // all 3 kept
    expect(state.localPaddleY).toBe(250); // 20 u lead within threshold — no anchor
    expect(newY).toBe(250); // render continuous
  });

  it('uses snapshot.p2Y and lastProcessedSequenceNumber.p2 for mySide=right (desync)', () => {
    const state = createPredictor(250);
    onLocalInput(state, 300, 0); // seq 1
    onLocalInput(state, 320, 1); // seq 2

    const snap = makeSnapshot(0, 2, 250, 30); // p2 acked seq 2, 220 u desync
    const newY = reconcile(state, snap, 'right');

    expect(state.buffer).toHaveLength(0); // both acked
    expect(newY).toBe(30); // snapshot.p2Y — beyond threshold → anchor
    expect(state.localPaddleY).toBe(30);
  });

  it('returns predicted base for empty buffer with within-threshold divergence', () => {
    const state = createPredictor(250);
    const snap = makeSnapshot(0, 0, 170, 200);
    const newY = reconcile(state, snap, 'left');

    // 80 u divergence is within the snap threshold — the prediction keeps
    // running; the glide toward lastTargetY (250) holds position and the
    // error self-heals unless a later snapshot exceeds the threshold.
    expect(newY).toBe(250);
    expect(state.localPaddleY).toBe(250);
  });

  it('RC.1 — divergence within threshold: predicted base keeps running (no 30 Hz reset)', () => {
    const state = createPredictor(250);
    onLocalInput(state, 400, 0);
    integrateLocalPaddle(state, 100); // glides 250 → 310 (600 u/s * 0.1 s)
    expect(state.localPaddleY).toBeCloseTo(310, 5);

    const snap = makeSnapshot(0, 0, 250, 250, 1); // server still at 250 (RTT lag)
    const newY = reconcile(state, snap, 'left');

    expect(state.localPaddleY).toBeCloseTo(310, 5); // base NOT reset to server
    expect(newY).toBeCloseTo(310, 5); // render continuous
  });

  it('RC.2 — divergence beyond threshold: hard re-anchor (genuine desync)', () => {
    const state = createPredictor(500);
    const snap = makeSnapshot(0, 0, 100, 250, 1); // 400 u behind the prediction
    const newY = reconcile(state, snap, 'left');

    expect(state.localPaddleY).toBe(100);
    expect(newY).toBe(100);
  });

  it('RC.3 — threshold boundary: divergence exactly at the threshold does NOT anchor', () => {
    const state = createPredictor(250);
    const serverY = 250 - RECONCILE_SNAP_THRESHOLD; // exactly threshold away
    const snap = makeSnapshot(0, 0, serverY, 250, 1);
    const newY = reconcile(state, snap, 'left');

    expect(state.localPaddleY).toBe(250);
    expect(newY).toBe(250);
  });

  it('RC.4 — negative divergence (server ahead) within threshold: base keeps running', () => {
    const state = createPredictor(100);
    const snap = makeSnapshot(0, 0, 180, 250, 1); // server 80 ahead
    const newY = reconcile(state, snap, 'left');

    expect(state.localPaddleY).toBe(100); // 80 u behind — within threshold
    expect(newY).toBe(100);
  });

  it('RC.5 — snap threshold is 1.5 paddle heights (RTT lead stays inside it)', () => {
    // 200 ms RTT at MAX_PADDLE_SPEED (600 u/s) = 120 u of legitimate lead.
    expect(RECONCILE_SNAP_THRESHOLD).toBe(120);
  });

  it('RC.6 — hard anchor re-bases the glide target too (divergence closes, no oscillation)', () => {
    // Native review WARNING (residual-divergence-no-closure): anchoring only
    // the position while keeping the stale lastTargetY lets the glide walk
    // straight back out of the authoritative state, re-opening the divergence
    // it just closed — anchor/glide/anchor oscillation under lost inputs.
    // Gaffer (Networked Physics): on a genuine desync, snap the FULL state
    // (position AND intent) to authority. The player's next input
    // re-establishes intent; held keyboard re-dispatches at 30 Hz.
    const state = createPredictor(250);
    onLocalInput(state, 440, 0); // stale intent far from the server truth
    integrateLocalPaddle(state, 200); // glides toward the stale target

    const snap = makeSnapshot(1, 0, 100, 250); // 200+ u desync → hard anchor
    const newY = reconcile(state, snap, 'left');

    expect(state.localPaddleY).toBe(100); // position re-based
    expect(state.lastTargetY).toBe(100); // intent re-based — THE FIX
    expect(newY).toBe(100);

    // Closure: frames of integration hold the authoritative position exactly
    // (no drift back toward the stale intent) until new input arrives.
    integrateLocalPaddle(state, 16);
    integrateLocalPaddle(state, 16);
    integrateLocalPaddle(state, 16);
    expect(state.localPaddleY).toBe(100);
  });
});

describe('localPaddleY read path (R3: dead accessor getLocalPaddleY removed)', () => {
  it('records intent without teleporting (input records intent, does not teleport)', () => {
    const state = createPredictor(300);
    expect(state.localPaddleY).toBe(300);

    onLocalInput(state, 400, 0);
    expect(state.localPaddleY).toBe(300); // intent recorded, position unchanged

    integrateLocalPaddle(state, 16);
    expect(state.localPaddleY).toBe(interpolatePaddle(300, 400, 16));
  });
});
