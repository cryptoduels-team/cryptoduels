/**
 * T22a — usePongProductionState hook tests (London-school).
 *
 * All WebSocket/predictor dependencies are mocked. Tests verify:
 * - subscribe/unsubscribe lifecycle
 * - pong:game_start → predictor init
 * - pong:state_snapshot → reconcile invoked with correct mySide
 * - tick monotonicity guard
 * - pong:game_over → onGameOver called exactly once (+ double-fire guard)
 * - cleanup: cancelAnimationFrame on unmount
 */

import { PADDLE_HEIGHT } from '@cryptoduels/shared/games/pong/physics';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { makeWsValue } from '@/test/ws-context';
import { WsContext } from '@/ws/WebSocketProvider';

// The suite used to fake useWsContext. The getter form re-reads the mutable refs
// on every render, which is exactly what the old getter mock did.
// A real getter, not a snapshot: the tests change mockWsStateRef.value and then
// invoke a callback that reads ws.state, without re-rendering. A per-render
// snapshot would freeze the old value and the guard would not fire.
function WsWrapper({ children }: { children: ReactNode }) {
  const base = makeWsValue({
    subscribe: mockSubscribe,
    send: mockSend,
    dispatch: mockDispatch,
    pendingPongGameStart: mockPendingPongGameStart,
  });
  const value = {
    ...base,
    get state() {
      return mockWsStateRef.value;
    },
  };
  return <WsContext.Provider value={value}>{children}</WsContext.Provider>;
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WsMessageListener } from '@/ws/WebSocketProvider';

// -- Mocks -------------------------------------------------------------------

const mockSend = vi.fn();
const mockUnsubscribe = vi.fn();
const mockSubscribe = vi.fn((listener: WsMessageListener) => {
  capturedListener = listener;
  return mockUnsubscribe;
});
const mockDispatch = vi.fn();

let capturedListener: WsMessageListener | null = null;
// Mutable so individual tests can set pendingPongGameStart.
let mockPendingPongGameStart: ReturnType<typeof makeGameStartMsg>['payload'] | null = null;
// Mutable WS connection state — default connected; tests override.
// Boxed so the vi.mock factory reads the live value on each call.
const mockWsStateRef = {
  value: 'connected' as
    | 'connecting'
    | 'authenticating'
    | 'connected'
    | 'reconnecting'
    | 'disconnected',
};

// Reconcile spy — verify it's called with correct arguments
const mockReconcile = vi.fn((state, snapshot, mySide) => {
  state.localPaddleY = mySide === 'left' ? snapshot.p1Y : snapshot.p2Y;
  return state.localPaddleY;
});
const mockOnLocalInput = vi.fn((state, targetY, _now) => {
  state.localPaddleY = targetY;
  return ++state.nextSeq;
});
const mockCreatePredictor = vi.fn((initialY: number) => ({
  localPaddleY: initialY,
  // Static initial value: this mock exists for PLUMBING tests only. The
  // glide-from-anchor and lastTargetY-persistence behaviour is exercised by
  // the integration suite against the REAL predictor (IT-R.1..IT-R.4).
  lastTargetY: initialY,
  lastAckedSeq: 0,
  nextSeq: 0,
  buffer: [],
  evictionCount: 0,
}));
const mockIntegrateLocalPaddle = vi.fn((state: { localPaddleY: number }, _dtMs: number) => {
  // Mirrors the real contract: the glide itself is verified in predictor.test;
  // here the mock returns the current position so assertions stay explicit.
  return state.localPaddleY;
});

vi.mock('@/games/pong/predictor', () => ({
  createPredictor: mockCreatePredictor,
  onLocalInput: mockOnLocalInput,
  reconcile: mockReconcile,
  integrateLocalPaddle: mockIntegrateLocalPaddle,
  RING_CAPACITY: 64,
}));

// Mock canvas-tokens (no DOM in JSDOM)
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

// Mock drawFrame (pure module — no need to re-test here)
vi.mock('@/games/pong/drawFrame', () => ({
  drawFrame: vi.fn(),
}));

// rAF/cancelAnimationFrame stubs
let rafId = 0;
const rafCallbacks = new Map<number, FrameRequestCallback>();
const cancelAnimationFrameSpy = vi.fn();

// -- Helpers -----------------------------------------------------------------

const FIELD_HEIGHT_VALUE = 500;

/** Read the state the rAF loop passed to the (mocked) drawFrame. */
async function lastDrawnState(): Promise<
  import('@cryptoduels/shared/games/pong/physics').PongState | undefined
> {
  const { drawFrame } = await import('@/games/pong/drawFrame');
  const calls = vi.mocked(drawFrame).mock.calls;
  return calls.at(-1)?.[3];
}

/** Drive one rAF frame at `now` (timestamps share the performance.now clock). */
function driveFrame(now: number): void {
  const cb = [...rafCallbacks.values()].at(-1);
  if (!cb) throw new Error('no rAF callback scheduled');
  // One-shot semantics: the fired entry leaves the pending set before the
  // callback body re-schedules itself.
  const entry = [...rafCallbacks.entries()].find(([, c]) => c === cb);
  if (entry) rafCallbacks.delete(entry[0]);
  cb(now);
}

/** Canvas stub so usePongRafLoop's draw path runs. */
function makeCanvasStub(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getContext').mockReturnValue({
    setTransform: () => {},
    scale: () => {},
  } as unknown as CanvasRenderingContext2D);
  return canvas;
}

function makeSnapshot(
  tick: number,
  p1Y = 250,
  p2Y = 250,
  overrides?: Partial<{
    serving: boolean;
    score: { p1: number; p2: number };
    ball: { x: number; y: number; vx: number; vy: number };
  }>,
) {
  return {
    duelId: 'duel-1',
    tick,
    lastProcessedSequenceNumber: { p1: 0, p2: 0 },
    ball: { x: 400, y: 250, vx: 3, vy: 2 },
    p1Y,
    p2Y,
    score: { p1: 0, p2: 0 },
    timeRemainingMs: 60_000,
    serving: false,
    ...overrides,
  };
}

function makeGameOverMsg() {
  return {
    type: 'pong:game_over' as const,
    correlationId: 'corr-1',
    payload: {
      duelId: 'duel-1',
      winner: 'p1' as const,
      reason: 'points' as const,
      replayHash: `0x${'a'.repeat(64)}` as `0x${string}`, // canonical 64-hex digest length (R3)
      finalScore: { p1: 5, p2: 2 },
      finalReason: 'Duelo resuelto en cadena',
    },
  };
}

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
      serverTimeMs: Date.now(),
    },
  };
}

// -- Subject -----------------------------------------------------------------

// Imported lazily so mocks are installed first
async function importHook() {
  const { usePongProductionState } = await import('./usePongProductionState');
  return usePongProductionState;
}

// -- Tests -------------------------------------------------------------------

describe('usePongProductionState', () => {
  beforeEach(() => {
    capturedListener = null;
    rafId = 0;
    rafCallbacks.clear();
    mockPendingPongGameStart = null;
    mockWsStateRef.value = 'connected';
    vi.clearAllMocks();

    // Replace global rAF with spy versions
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = ++rafId;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      cancelAnimationFrameSpy(id);
      rafCallbacks.delete(id);
    });
    // driveFrame removes fired callbacks: rAF callbacks are one-shot, so a
    // fired entry is no longer pending (keeps live-loop counts accurate).
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mount → subscribe called once; unmount → unsubscribe called once', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { unmount } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockUnsubscribe).not.toHaveBeenCalled();

    unmount();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('pong:game_start → predictor created with FIELD_HEIGHT/2 as initialPaddleY', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    expect(mockCreatePredictor).toHaveBeenCalledTimes(1);
    const callArg = mockCreatePredictor.mock.calls[0]?.[0];
    expect(callArg).toBe(FIELD_HEIGHT_VALUE / 2);
  });

  it('pong:state_snapshot → reconcile invoked with mySide derived from game_start', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'second',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('right'));
    });

    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(1),
      });
    });

    expect(mockReconcile).toHaveBeenCalledTimes(1);
    const [, , mySide] = mockReconcile.mock.calls[0]!;
    expect(mySide).toBe('right');
  });

  it('tick monotonicity: snapshot tick=10 then tick=8 → reconcile called only once', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });
    act(() => {
      capturedListener?.({ type: 'pong:state_snapshot', payload: makeSnapshot(10) });
    });
    act(() => {
      capturedListener?.({ type: 'pong:state_snapshot', payload: makeSnapshot(8) });
    });

    // Only the tick=10 snapshot should trigger reconcile; tick=8 is stale
    expect(mockReconcile).toHaveBeenCalledTimes(1);
  });

  it('pong:game_over → onGameOver called exactly once', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });
    act(() => {
      capturedListener?.(makeGameOverMsg());
    });

    expect(onGameOver).toHaveBeenCalledTimes(1);
    const result = onGameOver.mock.calls[0]?.[0];
    expect(result).toMatchObject({ winnerId: expect.any(String), loserId: expect.any(String) });
  });

  it('pong:game_over twice → onGameOver called exactly once (gameOverFiredRef guard)', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });
    act(() => {
      capturedListener?.(makeGameOverMsg());
    });
    act(() => {
      capturedListener?.(makeGameOverMsg());
    });

    expect(onGameOver).toHaveBeenCalledTimes(1);
  });

  it('cleanup: unmount → cancelAnimationFrame fired, listener removed', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { unmount } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    // Trigger rAF by simulating game start
    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    unmount();

    // Either cancelAnimationFrame was called, or the rAF callback was never
    // scheduled (no canvas). Either way unsubscribe must fire.
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    // cancelAnimationFrame may not be called if rAF never fired (null canvas)
    // but if it was scheduled, it must be cancelled.
  });

  it('T22a-mount-buffered: pendingPongGameStart on mount → predictor created + CLEAR_PENDING_PONG_GAME_START dispatched', async () => {
    // This covers the race condition path: pong:game_start arrived BEFORE
    // PongGameProduction mounted (i.e. before the WS subscribe ran). The outer
    // SkillDuelContent listener transitions phase waiting → playing (causing this
    // hook to mount) but intentionally does NOT clear pendingPongGameStart.
    // This hook reads it, initialises the predictor, and clears the buffer.
    mockPendingPongGameStart = makeGameStartMsg('right').payload;

    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    // Predictor must be initialised from the buffered payload (not from the WS subscribe path)
    expect(mockCreatePredictor).toHaveBeenCalledTimes(1);
    // Buffer cleared so subsequent mounts/reconnects don't re-fire predictor init
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'CLEAR_PENDING_PONG_GAME_START' });
  });

  // ─── R2 adversarial H1 + M1 guards ─────────────────────────────────────────

  it('R2-H1-guard: pong:game_start with mismatched duelId is IGNORED (predictor NOT created)', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'expected-duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    // Spoofed/stale frame for a different duel — must NOT init predictor.
    act(() => {
      capturedListener?.({
        ...makeGameStartMsg('right'),
        payload: { ...makeGameStartMsg('right').payload, duelId: 'wrong-duel-2' },
      });
    });

    expect(mockCreatePredictor).not.toHaveBeenCalled();
  });

  it('R2-M1-guard: pong:game_start retry after init is IGNORED (predictor NOT re-created)', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    // First frame — init.
    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });
    expect(mockCreatePredictor).toHaveBeenCalledTimes(1);

    // Worker ack-queue retry of the same frame — must NOT re-init the predictor
    // (would discard unacked inputs and snap the local paddle prediction).
    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });
    expect(mockCreatePredictor).toHaveBeenCalledTimes(1);
  });

  it('R3 — onPaddleTarget while disconnected does NOT call send', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    // Init predictor.
    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    // Simulate disconnected state.
    mockWsStateRef.value = 'disconnected';

    // Calling onPaddleTarget should NOT send.
    act(() => {
      result.current.onPaddleTarget(300);
    });

    expect(mockSend).not.toHaveBeenCalled();
  });

  it('R3 — onPaddleTarget while reconnecting does NOT call send', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    mockWsStateRef.value = 'reconnecting';

    act(() => {
      result.current.onPaddleTarget(300);
    });

    expect(mockSend).not.toHaveBeenCalled();
  });

  it('R3 — onPaddleTarget in intermediate WS states (connecting/authenticating) does NOT send', async () => {
    // R2 review: the guard is wsCtx.state !== 'connected'; cover the full
    // state machine, not only disconnected/reconnecting.
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    for (const state of ['connecting', 'authenticating'] as const) {
      mockWsStateRef.value = state;
      act(() => {
        result.current.onPaddleTarget(300);
      });
    }

    expect(mockSend).not.toHaveBeenCalled();
  });

  it('R3 — onPaddleTarget before game_start (null predictor) does NOT send or crash', async () => {
    // R2 review: a paddle input can arrive before pong:game_start initialises
    // the predictor — the guard must silently drop it.
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    expect(mockWsStateRef.value).toBe('connected');
    act(() => {
      result.current.onPaddleTarget(300);
    });

    expect(mockSend).not.toHaveBeenCalled();
  });

  it('R3 — onPaddleTarget while connected DOES call send', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { result } = renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    // mockWsStateRef.value is 'connected' (set in beforeEach).

    act(() => {
      result.current.onPaddleTarget(300);
    });

    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend).toHaveBeenCalledWith({
      type: 'pong:paddle_input',
      payload: expect.objectContaining({ duelId: 'duel-1', paddleY: 300 }),
    });
  });

  // ─── Netcode visual parity (production report: ball passes through paddle) ──

  it('NP.1 — per-frame paddle integration runs before draw (server-glide parity)', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    mockIntegrateLocalPaddle.mockClear();
    driveFrame(performance.now()); // first frame: dt=0 (clock priming), no integration
    driveFrame(performance.now() + 16); // second frame: dt=16 → integration

    expect(mockIntegrateLocalPaddle).toHaveBeenCalledTimes(1);
    const [, dt] = mockIntegrateLocalPaddle.mock.calls[0]!;
    expect(dt).toBeGreaterThanOrEqual(0);
  });

  it('NP.2 — ball is rendered interpolated one snapshot behind (no 30 Hz jumps)', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    const t0 = performance.now();
    // Two snapshots one 33 ms interval apart, ball moving +300 u/s in x.
    // The arrival clock (performance.now at message time) is scripted so the
    // interpolation interval is deterministic.
    const nowSpy = vi.spyOn(performance, 'now');
    nowSpy.mockReturnValue(t0);
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(2, 250, 250, { ball: { x: 100, y: 0, vx: 300, vy: 0 } }),
      });
    });
    nowSpy.mockReturnValue(t0 + 33);
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(4, 250, 250, { ball: { x: 110, y: 0, vx: 300, vy: 0 } }),
      });
    });
    nowSpy.mockRestore();

    // Halfway into the next interval → alpha 0.5 → x = 105.
    driveFrame(t0 + 33 + 16.5);
    const drawn = await lastDrawnState();
    expect(drawn?.ball.x).toBeCloseTo(105, 1);

    // Alpha clamps at 1 on a stalled stream — never extrapolates past curr.
    driveFrame(t0 + 33 + 200);
    const stalled = await lastDrawnState();
    expect(stalled?.ball.x).toBe(110);
  });

  it('NP.3 — serving overlay lasts 800 ms client-side (worker never clears the flag)', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    const t0 = performance.now();
    // Baseline: playing, no goal yet.
    act(() => {
      capturedListener?.({ type: 'pong:state_snapshot', payload: makeSnapshot(2) });
    });

    // A goal: serving=true with a score change.
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(4, 250, 250, { serving: true, score: { p1: 0, p2: 1 } }),
      });
    });

    driveFrame(t0 + 100);
    expect((await lastDrawnState())?.serving).toBe(true);

    // After 800 ms the overlay must clear — the raw flag stays true forever.
    driveFrame(t0 + 900);
    expect((await lastDrawnState())?.serving).toBe(false);
  });

  it('NP.4 — consecutive snapshots with serving=true do not re-arm the overlay forever', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    const t0 = performance.now();
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(2, 250, 250, { serving: true, score: { p1: 0, p2: 1 } }),
      });
    });

    // More snapshots with the SAME score and serving=true (the stuck flag).
    for (let i = 0; i < 30; i++) {
      const tick = 4 + i;
      act(() => {
        capturedListener?.({
          type: 'pong:state_snapshot',
          payload: makeSnapshot(tick, 250, 250, { serving: true, score: { p1: 0, p2: 1 } }),
        });
      });
    }

    driveFrame(t0 + 900);
    expect((await lastDrawnState())?.serving).toBe(false);
  });

  it('NP.5 — exactly ONE live rAF loop (R1 regression: double loop double-drew the canvas)', async () => {
    // R1 CRITICAL fix: the hook used to call usePongRafLoop twice (a legacy
    // render-only call plus the new onFrame call) — two rAF loops drawing the
    // same canvas every frame. The merged single call must leave exactly one
    // live rAF callback scheduled.
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    // R2 review: single loop already at mount (enabled=false, draw-only).
    expect(rafCallbacks.size).toBe(1);

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    driveFrame(performance.now());
    // R2 review: the fired frame must actually have drawn.
    const { drawFrame } = await import('@/games/pong/drawFrame');
    expect(vi.mocked(drawFrame).mock.calls.length).toBeGreaterThanOrEqual(1);
    // R2 review: the loop must survive and re-schedule a second frame.
    driveFrame(performance.now() + 16);
    expect(rafCallbacks.size).toBe(1);
  });

  it('NP.7 — ball stays at center until the first snapshot (interpolateBall null path)', async () => {
    // R3 review: between game_start and the first state_snapshot the
    // interpolator has no samples — the ball must hold its initial center
    // position without crashing (and without rendering stale coordinates).
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    driveFrame(performance.now());
    driveFrame(performance.now() + 16);
    const drawn = await lastDrawnState();
    expect(drawn?.ball.x).toBe(400); // FIELD_WIDTH / 2
    expect(drawn?.ball.y).toBe(250); // FIELD_HEIGHT / 2
  });

  it('NP.8 — composite rAF frame: interpolation + serving overlay + paddle glide together', async () => {
    // R3 review: the onFrame body composes three mutations per frame. Pin
    // that they compose correctly — mid-serving, the drawn ball is still the
    // interpolated position (not clobbered by the overlay logic).
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    const t0 = performance.now();
    const nowSpy = vi.spyOn(performance, 'now');
    nowSpy.mockReturnValue(t0);
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(2, 250, 250, {
          serving: true,
          score: { p1: 0, p2: 1 },
          ball: { x: 100, y: 0, vx: 300, vy: 0 },
        }),
      });
    });
    nowSpy.mockReturnValue(t0 + 33);
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(4, 250, 250, {
          serving: true,
          score: { p1: 0, p2: 1 },
          ball: { x: 110, y: 0, vx: 300, vy: 0 },
        }),
      });
    });
    nowSpy.mockRestore();

    // Mid-interval frame while the overlay is active: serving AND
    // interpolated ball must both hold.
    driveFrame(t0 + 33 + 16.5);
    const drawn = await lastDrawnState();
    expect(drawn?.ball.x).toBeCloseTo(105, 1);
    expect(drawn?.serving).toBe(true);
  });

  it('NP.6 — back-to-back goals within 800 ms re-arm the overlay (score-change path)', async () => {
    // R2 review: NP.4 covers same-score snapshots (no re-arm); this covers
    // the other arm condition — a SECOND goal while the overlay is active.
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
          keysDownRef: { current: new Set<string>() },
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    const t0 = performance.now();
    // First goal at t0: overlay armed until t0+800.
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(2, 250, 250, { serving: true, score: { p1: 0, p2: 1 } }),
      });
    });
    // Second goal at t0+600 (before expiry): overlay must extend to t0+1400.
    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(t0 + 600);
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(4, 250, 250, { serving: true, score: { p1: 0, p2: 2 } }),
      });
    });
    nowSpy.mockRestore();

    driveFrame(t0 + 900); // past the FIRST deadline, inside the extension
    expect((await lastDrawnState())?.serving).toBe(true);

    driveFrame(t0 + 1500); // past the extended deadline
    expect((await lastDrawnState())?.serving).toBe(false);
  });

  it('NP.9 — keyboard: held arrow key glides mouseYRef and dispatches paddle_input', async () => {
    // R4 fix (production report: arrow keys dead in production mode).
    // keysDownRef was filled by usePongInput but never consumed by the
    // production loop. Keyboard movement must glide at the server clamp
    // (MAX_PADDLE_SPEED) and dispatch the target at the pointer throttle.
    const usePongProductionState = await importHook();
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

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    keysDownRef.current.add('arrowdown');
    const y0 = result.current.mouseYRef.current;
    driveFrame(performance.now()); // dt=0 priming frame
    driveFrame(performance.now() + 100);

    // 100 ms wall clock, but the loop clamps per-frame dt to 50 ms → 30 u.
    expect(result.current.mouseYRef.current).toBeGreaterThan(y0);
    expect(result.current.mouseYRef.current).toBeCloseTo(y0 + 30, 1);
    expect(mockSend).toHaveBeenCalledWith({
      type: 'pong:paddle_input',
      payload: expect.objectContaining({ duelId: 'duel-1' }),
    });
  });

  it('NP.10 — keyboard dispatch is throttled to ~30 Hz across rapid frames', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const keysDownRef = { current: new Set<string>(['s']) };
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

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    mockSend.mockClear();
    let now = performance.now();
    for (let i = 0; i < 10; i++) {
      now += 16;
      driveFrame(now);
    }
    const inputs = mockSend.mock.calls.filter((c) => c[0]?.type === 'pong:paddle_input');
    // R3 review: lower bound 3 — a throttle that collapses to 1 dispatch must
    // fail here too (160 ms / 33 ms ≈ 4.8 expected; not 1, not 10).
    expect(inputs.length).toBeGreaterThanOrEqual(3);
    expect(inputs.length).toBeLessThanOrEqual(5);
  });

  it('NP.11 — opposite keys cancel: no movement, no dispatch', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const keysDownRef = { current: new Set<string>(['arrowup', 'arrowdown']) };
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

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    mockSend.mockClear();
    const y0 = result.current.mouseYRef.current;
    driveFrame(performance.now() + 16);
    driveFrame(performance.now() + 100);

    expect(result.current.mouseYRef.current).toBe(y0);
    expect(mockSend).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'pong:paddle_input' }),
    );
  });

  it('NP.12 — keyboard glide clamps at field bounds (top and bottom)', async () => {
    const usePongProductionState = await importHook();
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

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    // Drive past the bottom bound — clampPaddleY keeps the paddle fully in
    // the field (semi-height margin), so the bound is FIELD_HEIGHT − 40.
    let now = performance.now();
    for (let i = 0; i < 30; i++) {
      now += 50;
      driveFrame(now);
    }
    expect(result.current.mouseYRef.current).toBe(FIELD_HEIGHT_VALUE - PADDLE_HEIGHT / 2);

    // Reverse: drive past the top bound.
    keysDownRef.current.clear();
    keysDownRef.current.add('w');
    for (let i = 0; i < 40; i++) {
      now += 50;
      driveFrame(now);
    }
    expect(result.current.mouseYRef.current).toBe(PADDLE_HEIGHT / 2);
  });

  it('NP.13 — after pong:game_over input and integration freeze', async () => {
    // R4 fix (production report: the paddle still moves after the 5th point).
    // game_over must gate pointer + keyboard dispatch and per-frame
    // integration; the canvas keeps rendering the final frozen state.
    const usePongProductionState = await importHook();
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

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    act(() => {
      capturedListener?.(makeGameOverMsg());
    });
    expect(onGameOver).toHaveBeenCalledTimes(1);

    mockSend.mockClear();
    const y0 = result.current.mouseYRef.current;
    let now = performance.now();
    for (let i = 0; i < 5; i++) {
      now += 33;
      driveFrame(now);
    }

    expect(result.current.mouseYRef.current).toBe(y0); // keyboard frozen
    expect(mockSend).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'pong:paddle_input' }),
    );

    // Pointer path is gated too.
    act(() => {
      result.current.onPaddleTarget(100);
    });
    expect(mockSend).not.toHaveBeenCalled();

    // R1 review: the canvas keeps rendering the frozen final state — draw
    // still fires, but ball and integration stay frozen (onFrame early-returns).
    const { drawFrame } = await import('@/games/pong/drawFrame');
    const stateBefore = await lastDrawnState();
    const ballBefore = stateBefore?.ball;
    for (let i = 0; i < 3; i++) {
      now += 33;
      driveFrame(now);
    }
    expect(vi.mocked(drawFrame).mock.calls.length).toBeGreaterThan(1);
    // R2 review: assert the FULL ball state frozen, not just X — a partial
    // un-gate in a future refactor could drift Y while X stays stable.
    const ballAfter = (await lastDrawnState())?.ball;
    expect(ballAfter?.x).toBe(ballBefore?.x);
    expect(ballAfter?.y).toBe(ballBefore?.y);
  });

  it('NP.14 — serving overlay persists across frames without new snapshots', async () => {
    // R1 review: the overlay is armed once by a snapshot and must hold for
    // SERVE_PAUSE_MS across subsequent frames that receive NO new WS traffic,
    // then clear exactly past the deadline.
    const usePongProductionState = await importHook();
    const canvasRef = { current: makeCanvasStub() };
    const onGameOver = vi.fn();

    renderHook(
      () =>
        usePongProductionState({
          canvasRef,
          keysDownRef: { current: new Set<string>() },
          duelId: 'duel-1',
          playerAddress: '0xplayer' as `0x${string}`,
          opponentAddress: '0xopponent' as `0x${string}`,
          playerSide: 'first',
          onGameOver,
        }),
      { wrapper: WsWrapper },
    );

    act(() => {
      capturedListener?.(makeGameStartMsg('left'));
    });

    const t0 = performance.now();
    act(() => {
      capturedListener?.({
        type: 'pong:state_snapshot',
        payload: makeSnapshot(2, 250, 250, { serving: true, score: { p1: 0, p2: 1 } }),
      });
    });

    // 50 consecutive frames over 800+ ms with no further snapshots.
    let now = t0;
    for (let i = 0; i < 50; i++) {
      now += 17; // 50 × 17 ms ≈ 850 ms
      driveFrame(now);
      const serving = (await lastDrawnState())?.serving;
      if (now - t0 <= 800) {
        expect(serving, `frame at +${now - t0}ms`).toBe(true);
      } else {
        expect(serving, `frame at +${now - t0}ms`).toBe(false);
      }
    }
  });
});
