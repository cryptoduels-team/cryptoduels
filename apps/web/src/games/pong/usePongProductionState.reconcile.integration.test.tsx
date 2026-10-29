/**
 * Integration tests — production netcode reconciliation continuity (R4).
 *
 * Unlike usePongProductionState.test.tsx (London-school, predictor mocked),
 * these run the REAL predictor, applySnapshot, and interpolation modules and
 * simulate a full input → server-glide → snapshot loop. They pin the visual
 * contract of the production report "paddle moves in jerks": reconciling a
 * 30 Hz snapshot stream must NEVER snap the rendered paddle back to the
 * (RTT-lagged) server position — the divergence is carried as a decaying
 * offset (Gaffer on Games, smooth correction).
 *
 * Server model: glides the paddle at MAX_PADDLE_SPEED (600 u/s) from the
 * moment the input would arrive (100 ms network delay), snapshotting every
 * 33 ms. Client renders one frame per 16 ms.
 */

import { PADDLE_HEIGHT } from '@cryptoduels/shared/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/games/pong/types';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { makeWsValue } from '@/test/ws-context';
import { WsContext } from '@/ws/WebSocketProvider';

// The suite used to fake useWsContext. The supplied value keeps the same
// subscribe contract: it captures the listener so the test can deliver messages.
const subscribe = (listener: WsMessageListener) => {
  capturedListener = listener;
  return () => {
    capturedListener = null;
  };
};

function WsWrapper({ children }: { children: ReactNode }) {
  return (
    <WsContext.Provider
      value={makeWsValue({
        subscribe,
        send: mockSend,
        dispatch: () => {},
        state: 'connected',
        pendingPongGameStart: null,
      })}
    >
      {children}
    </WsContext.Provider>
  );
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WsMessageListener } from '@/ws/WebSocketProvider';

const mockSend = vi.fn();

vi.mock('@/games/shared/canvas-tokens', () => ({
  getCanvasTokens: vi.fn(() => ({
    background: 'black',
    backgroundSubtle: 'slateblue',
    surfaceElevated: 'teal',
    foreground: 'white',
    accent: 'red',
    danger: 'red',
    textDimmed: 'gray',
    textSecondary: 'lightgray',
    borderSubtle: 'dimgray',
    backgroundElevated: 'olive',
    backgroundSurface: 'maroon',
  })),
}));

vi.mock('@/games/pong/drawFrame', () => ({
  drawFrame: vi.fn(),
}));

let capturedListener: WsMessageListener | null = null;

// rAF stubs (same one-shot semantics as the unit-test harness)
let rafId = 0;
const rafCallbacks = new Map<number, FrameRequestCallback>();

beforeEach(() => {
  rafId = 0;
  rafCallbacks.clear();
  capturedListener = null;
  mockSend.mockClear();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafCallbacks.set(++rafId, cb);
    return rafId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafCallbacks.delete(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function lastDrawnState(): Promise<
  import('@cryptoduels/shared/games/pong/physics').PongState | undefined
> {
  const { drawFrame } = await import('@/games/pong/drawFrame');
  return vi.mocked(drawFrame).mock.calls.at(-1)?.[3];
}

function driveFrame(now: number): void {
  const entry = [...rafCallbacks.entries()].at(-1);
  if (!entry) throw new Error('no rAF callback scheduled');
  rafCallbacks.delete(entry[0]);
  entry[1](now);
}

/**
 * Drive the render loop for `durationMs`, streaming server snapshots at 30 Hz, and
 * return the paddle Y of every rendered frame.
 *
 * Extracted from the IT-R.3 test body: the loop is plumbing (advance the clock,
 * deliver a snapshot when one is due, drive one frame, record what was drawn), and
 * keeping it inline pushed that test past the 80-line budget for a single
 * behaviour. The test now reads as assertions over the recorded positions.
 */
async function driveAndRecord(
  nowSpy: { mockReturnValue: (v: number) => unknown },
  startMs: number,
  durationMs: number,
): Promise<number[]> {
  let tick = 1;
  let nextSnapshotAt = 0;
  const drawn: number[] = [];
  for (let elapsed = 0; elapsed <= durationMs; elapsed += 16) {
    const now = startMs + elapsed;
    nowSpy.mockReturnValue(now);
    if (elapsed >= nextSnapshotAt) {
      const snap = makeServerSnapshot(tick++, elapsed);
      act(() => {
        capturedListener?.({ type: 'pong:state_snapshot', payload: snap });
      });
      nextSnapshotAt += 33;
    }
    driveFrame(now);
    drawn.push((await lastDrawnState())?.p1Y ?? -1);
  }
  return drawn;
}

/** Server-side view: how many paddle_input messages have arrived so far.
 *  Used as the snapshot's ack — under TCP the server acks everything it
 *  receives by the next 30 Hz snapshot. */
function dispatchedInputCount(): number {
  return mockSend.mock.calls.filter((c) => c[0]?.type === 'pong:paddle_input').length;
}

function makeCanvasStub(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getContext').mockReturnValue({
    setTransform: () => {},
    scale: () => {},
  } as unknown as CanvasRenderingContext2D);
  return canvas;
}

function makeGameStart() {
  return makeGameStartMsg('left');
}

/** Full game_start message factory (matches the WS schema). */
function makeGameStartMsg(side: 'left' | 'right' = 'left') {
  return {
    type: 'pong:game_start' as const,
    correlationId: 'corr-start',
    payload: {
      duelId: 'duel-1',
      side,
      opponentAddress: '0xopponent' as `0x${string}`,
      seed: 42,
      fieldDimensions: { width: 800 as const, height: 500 as const },
      paddleConfig: { width: 12, height: 80, margin: 24, maxSpeed: 600 },
      ballConfig: { size: 10, initialSpeed: 300, maxSpeed: 700, speedIncrement: 1.06 },
      pointsToWin: 5 as const,
      gameDurationMs: 60_000 as const,
      snapshotRateHz: 30 as const,
      // Fixed constant: virtual-time determinism (native review finding
      // R3-integration-date-now — no wall clock inside a deterministic sim).
      serverTimeMs: 1_000_000,
    },
  };
}

/** Server snapshot: p1 glides at 600 u/s from 250 toward 450, starting at
 *  SERVER_START_MS (input travel delay). Ball parked at center.
 *  `ackedSeq` models server-side input processing: by default the server
 *  acks every paddle_input dispatched so far (healthy TCP path — no
 *  re-assertions); pass 0 to simulate a server that never receives the
 *  client's inputs (IT-R.5, lossy path). */
function makeServerSnapshot(
  tick: number,
  elapsedMs: number,
  ackedSeq: number = dispatchedInputCount(),
): PongStateSnapshot {
  const SERVER_START_MS = 100;
  const raw =
    elapsedMs <= SERVER_START_MS
      ? 250
      : Math.min(450, 250 + 600 * ((elapsedMs - SERVER_START_MS) / 1000));
  return {
    duelId: 'duel-1',
    tick,
    lastProcessedSequenceNumber: { p1: ackedSeq, p2: 0 },
    ball: { x: 400, y: 250, vx: 0, vy: 0 },
    p1Y: raw,
    p2Y: 250,
    score: { p1: 0, p2: 0 },
    timeRemainingMs: 60_000,
    serving: false,
  };
}

describe('production reconcile continuity (integration, real predictor)', () => {
  it('IT-R.1 — glide render never snaps back to the lagged server position', async () => {
    const { usePongProductionState } = await import('./usePongProductionState');
    const canvasRef = { current: makeCanvasStub() };
    const keysDownRef = { current: new Set<string>() };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          keysDownRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
        }),
      { wrapper: WsWrapper },
    );

    const nowSpy = vi.spyOn(performance, 'now');
    let now = 1000;
    nowSpy.mockReturnValue(now);

    act(() => {
      capturedListener?.(makeGameStart());
    });

    // Player flicks the mouse to the bottom at t=0 (client clock).
    act(() => {
      result.current.onPaddleTarget(450);
    });

    // Drive 1.5 s: snapshots every 33 ms (server clock), render every 16 ms.
    let tick = 1;
    let nextSnapshotAt = 0;
    const drawn: number[] = [];
    for (let elapsed = 0; elapsed <= 1500; elapsed += 16) {
      now = 1000 + elapsed;
      nowSpy.mockReturnValue(now);
      if (elapsed >= nextSnapshotAt) {
        const snap = makeServerSnapshot(tick++, elapsed);
        act(() => {
          capturedListener?.({ type: 'pong:state_snapshot', payload: snap });
        });
        nextSnapshotAt += 33;
      }
      driveFrame(now);
      drawn.push((await lastDrawnState())?.p1Y ?? -1);
    }

    nowSpy.mockRestore();

    // 1. The rendered paddle must reach the flick target.
    expect(drawn.at(-1)).toBeGreaterThan(430);

    // 2. THE REGRESSION PIN: no rendered frame may jump backwards toward the
    //    RTT-lagged server position while gliding (the old hard-anchor
    //    reconcile produced 30 Hz sawtooth back-jumps of tens of units).
    let maxBackJump = 0;
    for (let i = 1; i < drawn.length; i++) {
      const backJump = drawn[i - 1]! - drawn[i]!;
      if (backJump > maxBackJump) maxBackJump = backJump;
    }
    // Only tiny numerical/decay wiggle allowed — not a snapshot snap.
    expect(maxBackJump).toBeLessThan(1);

    // 3. The paddle must never render below the last authoritative base by
    //    more than the clamp margin (it leads, never falls behind oddly).
    expect(drawn.every((y) => y >= 250 - PADDLE_HEIGHT / 2)).toBe(true);
  });

  it('IT-R.2 — render converges onto the authoritative position after settle', async () => {
    const { usePongProductionState } = await import('./usePongProductionState');
    const canvasRef = { current: makeCanvasStub() };
    const keysDownRef = { current: new Set<string>() };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          keysDownRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
        }),
      { wrapper: WsWrapper },
    );

    const nowSpy = vi.spyOn(performance, 'now');
    let now = 2000;
    nowSpy.mockReturnValue(now);

    act(() => {
      capturedListener?.(makeGameStart());
    });
    act(() => {
      result.current.onPaddleTarget(450);
    });

    let tick = 1;
    let nextSnapshotAt = 0;
    let finalDrawn = -1;
    let serverFinal = -1;
    for (let elapsed = 0; elapsed <= 2000; elapsed += 16) {
      now = 2000 + elapsed;
      nowSpy.mockReturnValue(now);
      if (elapsed >= nextSnapshotAt) {
        const snap = makeServerSnapshot(tick++, elapsed);
        serverFinal = snap.p1Y;
        act(() => {
          capturedListener?.({ type: 'pong:state_snapshot', payload: snap });
        });
        nextSnapshotAt += 33;
      }
      driveFrame(now);
      finalDrawn = (await lastDrawnState())?.p1Y ?? -1;
    }

    nowSpy.mockRestore();

    // Server reached its target; the decaying offset has settled (~5 tau).
    expect(serverFinal).toBe(450);
    expect(Math.abs(finalDrawn - serverFinal)).toBeLessThan(5);
  });

  it('IT-R.3 — keyboard path through the full reconcile pipeline (no snap-back)', async () => {
    // R1 review (HIGH): the keyboard fix (R4) must be validated through the
    // SAME integration pipeline as the pointer path: keysDownRef → rAF frame
    // → 30 Hz throttle → onLocalInput → predictor glide → reconcile → render.
    const { usePongProductionState } = await import('./usePongProductionState');
    const canvasRef = { current: makeCanvasStub() };
    const keysDownRef = { current: new Set<string>(['arrowdown']) };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          keysDownRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
        }),
      { wrapper: WsWrapper },
    );

    const nowSpy = vi.spyOn(performance, 'now');
    nowSpy.mockReturnValue(3000);

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    // Player holds arrowdown from t=0; the keyboard glide accumulates the
    // target while snapshots stream in (server glides toward the dispatches).
    const drawn = await driveAndRecord(nowSpy, 3000, 1500);

    nowSpy.mockRestore();

    // 1. Keyboard drove the paddle to its clamp bound (glide worked
    //    end-to-end; clampPaddleY bounds are FIELD_HEIGHT − PADDLE_HEIGHT/2
    //    = 460 — a broken clamp (e.g. using FIELD_HEIGHT) would render past
    //    the field edge and fail the upper bound).
    expect(Math.max(...drawn)).toBeGreaterThanOrEqual(455);
    expect(Math.max(...drawn)).toBeLessThanOrEqual(460);

    // 2. THE REGRESSION PIN: while the key is held, no rendered frame jumps
    //    backwards (the old per-snapshot hard anchor produced sawtooth
    //    back-jumps). The client may legitimately lead the lagged server,
    //    but never resets to it.
    let maxBackJump = 0;
    for (let i = 1; i < drawn.length; i++) {
      const backJump = drawn[i - 1]! - drawn[i]!;
      if (backJump > maxBackJump) maxBackJump = backJump;
    }
    expect(maxBackJump).toBeLessThan(1);

    // 3. THROTTLE PARITY (R2 review HIGH): the keyboard dispatches through
    //    the same 33 ms throttle as the pointer path. The server bucket is
    //    40 tokens at 30/s refill — an unthrottled per-frame flood (94
    //    messages) would be dropped server-side and the visual glide would
    //    be an illusion. Expect ~47 dispatches over 1504 ms; bound 30..50.
    const inputCount = mockSend.mock.calls.filter(
      (call) => (call[0] as { type: string }).type === 'pong:paddle_input',
    ).length;
    expect(inputCount).toBeGreaterThanOrEqual(30);
    expect(inputCount).toBeLessThanOrEqual(50);
  });

  it('IT-R.4 — keyboard release: glide converges to the last target without anchoring', async () => {
    // R2 review MEDIUM: players release keys to stop at a position. After
    // release, direction → 0, the target stops accumulating, and the
    // prediction coasts to the last dispatched target while the server
    // glides to its own final position. No hard anchor may fire (divergence
    // stays within RECONCILE_SNAP_THRESHOLD).
    const { usePongProductionState } = await import('./usePongProductionState');
    const canvasRef = { current: makeCanvasStub() };
    const keysDownRef = { current: new Set<string>(['arrowdown']) };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          keysDownRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
        }),
      { wrapper: WsWrapper },
    );

    const nowSpy = vi.spyOn(performance, 'now');
    let now = 3000;
    nowSpy.mockReturnValue(now);

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    const RELEASE_AT_MS = 600;
    let tick = 1;
    let nextSnapshotAt = 0;
    const drawn: number[] = [];
    for (let elapsed = 0; elapsed <= 1500; elapsed += 16) {
      now = 3000 + elapsed;
      nowSpy.mockReturnValue(now);
      if (elapsed >= RELEASE_AT_MS && keysDownRef.current.size > 0) {
        keysDownRef.current.clear(); // release: target freezes at ~460 (clamped)
      }
      if (elapsed >= nextSnapshotAt) {
        const snap = makeServerSnapshot(tick++, elapsed);
        act(() => {
          capturedListener?.({ type: 'pong:state_snapshot', payload: snap });
        });
        nextSnapshotAt += 33;
      }
      driveFrame(now);
      drawn.push((await lastDrawnState())?.p1Y ?? -1);
    }

    nowSpy.mockRestore();

    // Server's model caps its glide at 450; the client coasts to its last
    // clamped target (~460). Divergence ~10 « RECONCILE_SNAP_THRESHOLD=120,
    // so no hard anchor — pinned by the monotonic render below.
    const finalDrawn = drawn.at(-1)!;
    expect(finalDrawn).toBeGreaterThanOrEqual(440);
    expect(finalDrawn).toBeLessThanOrEqual(462);

    // No back-jump anywhere, including across the release transition.
    let maxBackJump = 0;
    for (let i = 1; i < drawn.length; i++) {
      const backJump = drawn[i - 1]! - drawn[i]!;
      if (backJump > maxBackJump) maxBackJump = backJump;
    }
    expect(maxBackJump).toBeLessThan(1);
  });

  it('IT-R.5 — silent input loss: intent re-assertion closes sub-threshold divergence', async () => {
    // Native review WARNING R3-subthreshold-divergence-no-closure: a silently
    // dropped send (WS buffered/dying socket) leaves the server gliding to a
    // stale target while the client glides to its intent — divergence within
    // RECONCILE_SNAP_THRESHOLD that never closes (no anchor, no shared
    // target). Fix: if the last unacked buffer entry is older than
    // PADDLE_INPUT_REASSERT_MS (250 ms ≈ 7.5 snapshots — well beyond healthy
    // ack latency), the snapshot handler re-dispatches the current intent.
    // Target-Y semantics make the re-send idempotent (same glide target).
    const { usePongProductionState } = await import('./usePongProductionState');
    const canvasRef = { current: makeCanvasStub() };
    const keysDownRef = { current: new Set<string>(['arrowdown']) };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          keysDownRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
        }),
      { wrapper: WsWrapper },
    );

    const nowSpy = vi.spyOn(performance, 'now');
    let now = 3000;
    nowSpy.mockReturnValue(now);

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    // Phase 1 (0..200 ms): hold arrowdown; server NEVER acks (lossy path).
    let tick = 1;
    let nextSnapshotAt = 0;
    for (let elapsed = 0; elapsed <= 200; elapsed += 16) {
      now = 3000 + elapsed;
      nowSpy.mockReturnValue(now);
      if (elapsed >= nextSnapshotAt) {
        act(() => {
          capturedListener?.({
            type: 'pong:state_snapshot',
            payload: makeServerSnapshot(tick++, elapsed, 0),
          });
        });
        nextSnapshotAt += 33;
      }
      driveFrame(now);
    }
    const intentAtRelease = result.current.mouseYRef.current;
    const inputsAtRelease = dispatchedInputCount();
    keysDownRef.current.clear(); // release: throttle path stops, re-assert path owns recovery

    // Phase 2 (200..600 ms): no key held → zero throttle dispatches. Any send
    // here is an intent re-assertion. Last unacked entry is ~192 ms old at
    // release; the 250 ms age gate trips on the snapshot near +480 ms.
    for (let elapsed = 216; elapsed <= 600; elapsed += 16) {
      now = 3000 + elapsed;
      nowSpy.mockReturnValue(now);
      if (elapsed >= nextSnapshotAt) {
        act(() => {
          capturedListener?.({
            type: 'pong:state_snapshot',
            payload: makeServerSnapshot(tick++, elapsed, 0),
          });
        });
        nextSnapshotAt += 33;
      }
      driveFrame(now);
    }

    // 1. Exactly ONE re-assertion fired in the window (age gate holds): the
    //    unacked entry's age resets on each re-assert, so the next one is
    //    ~250 ms later — outside this window.
    expect(dispatchedInputCount() - inputsAtRelease).toBe(1);

    // 2. The re-assertion carried the player's held intent (not a reset to
    //    the lagged server position): target-Y idempotence.
    const lastInput = mockSend.mock.calls
      .filter((c) => (c[0] as { type?: string }).type === 'pong:paddle_input')
      .at(-1) as [{ payload: { paddleY: number } }];
    expect(lastInput[0].payload.paddleY).toBeCloseTo(intentAtRelease, 5);
  });
});
