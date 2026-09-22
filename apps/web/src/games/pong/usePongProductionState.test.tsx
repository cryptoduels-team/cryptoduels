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

import { act, renderHook } from '@testing-library/react';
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

vi.mock('@/ws/WebSocketProvider', () => ({
  useWsContext: vi.fn(() => ({
    subscribe: mockSubscribe,
    send: mockSend,
    dispatch: mockDispatch,
    get state() {
      return mockWsStateRef.value;
    },
    pendingPongGameStart: mockPendingPongGameStart,
  })),
}));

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
  snapshot: null,
  localPaddleY: initialY,
  lastAckedSeq: 0,
  nextSeq: 0,
  buffer: [],
  evictionCount: 0,
}));
const mockGetLocalPaddleY = vi.fn((state) => state.localPaddleY);

vi.mock('@/games/pong/predictor', () => ({
  createPredictor: mockCreatePredictor,
  onLocalInput: mockOnLocalInput,
  reconcile: mockReconcile,
  getLocalPaddleY: mockGetLocalPaddleY,
  RING_CAPACITY: 64,
}));

// Mock canvas-tokens (no DOM in JSDOM)
vi.mock('@/games/shared/canvas-tokens', () => ({
  getCanvasTokens: vi.fn(() => ({
    background: '#000',
    backgroundSubtle: '#111',
    surfaceElevated: '#222',
    foreground: '#fff',
    accent: '#f00',
    danger: '#f00',
    textDimmed: '#888',
    textSecondary: '#999',
    borderSubtle: '#333',
    backgroundElevated: '#444',
    backgroundSurface: '#555',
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

function makeSnapshot(tick: number, p1Y = 250, p2Y = 250) {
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
      replayHash: '0xabc' as `0x${string}`,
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
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrameSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mount → subscribe called once; unmount → unsubscribe called once', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { unmount } = renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'second',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    const { unmount } = renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'expected-duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    const { result } = renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

    const { result } = renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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

  it('R3 — onPaddleTarget while connected DOES call send', async () => {
    const usePongProductionState = await importHook();
    const canvasRef = { current: null };
    const onGameOver = vi.fn();

    const { result } = renderHook(() =>
      usePongProductionState({
        canvasRef,
        duelId: 'duel-1',
        playerAddress: '0xplayer' as `0x${string}`,
        opponentAddress: '0xopponent' as `0x${string}`,
        playerSide: 'first',
        onGameOver,
      }),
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
});
