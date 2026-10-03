/**
 * usePongGameLoop tests — rAF loop with HiDPI canvas setup, physics tick,
 * scoring, timer, sudden-death resolution state, and crash recovery.
 *
 * Strategy:
 *   - Stub requestAnimationFrame so we can step the loop deterministically.
 *   - Stub canvas.getContext('2d') to return a fake CanvasRenderingContext2D
 *     that records calls (we don't care about pixel output).
 *   - Mock getCanvasTokens to return stable tokens.
 *   - Use a real PongState (not mocked) so physics interactions are realistic.
 */

import {
  createInitialState,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  POINTS_TO_WIN,
  type PongState,
  SERVE_PAUSE_MS,
  SUDDEN_DEATH_MAX_MS,
} from '@cryptoduels/shared/games/pong/physics';
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { tokensSpy, cryptoFloatSpy } = vi.hoisted(() => ({
  tokensSpy: vi.fn(),
  cryptoFloatSpy: vi.fn().mockReturnValue(0.5),
}));

vi.mock('@/games/shared/canvas-tokens', () => ({
  getCanvasTokens: tokensSpy,
}));
vi.mock('@/shared/lib/random', () => ({
  cryptoRandomFloat: cryptoFloatSpy,
}));

import { usePongGameLoop } from '@/games/pong/usePongGameLoop';

// Delegating mock: real tick by default; UGL.SD4 overrides the return value
// to exercise the unreachable winner-null invariant branch.
const advancePongTickSpy = vi.hoisted(() => vi.fn());
vi.mock('@cryptoduels/shared/games/pong/tick', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cryptoduels/shared/games/pong/tick')>();
  advancePongTickSpy.mockImplementation(actual.advancePongTick);
  return { ...actual, advancePongTick: advancePongTickSpy };
});

interface HostHandles {
  canvas: HTMLCanvasElement;
  stateRef: { current: PongState };
  mouseYRef: { current: number };
  keysDownRef: { current: Set<string> };
  serveTimerRef: { current: number };
  gameOverRef: { current: boolean };
  botFnRef: { current: ((y: number, c: number, dt: number) => number) | null };
}

interface SetupOpts {
  /** Force getContext('2d') to return null to test the no_2d_context branch. */
  noContext?: boolean;
  /** Provide a custom initial PongState override. */
  initialState?: Partial<PongState>;
  /** Whether the loop should set gameOverRef.current = true on mount (skip). */
  gameOver?: boolean;
  /** 'first' = left paddle. */
  playerSide?: 'first' | 'second';
  /** Custom bot fn for tests that exercise the bot path. */
  botFn?: ((y: number, c: number, dt: number) => number) | null;
}

// Spies live at module scope and are RESET (not reassigned) in beforeEach so
// any test-level mockImplementationOnce queue survives the call to setupGameLoop.
const endGameSpy = vi.fn();
const drawFrameSpy = vi.fn();

function setupGameLoop(opts: SetupOpts = {}) {
  let captured: HostHandles | null = null;

  function Host() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const initial = createInitialState();
    const stateRef = useRef<PongState>({ ...initial, ...opts.initialState });
    const mouseYRef = useRef(FIELD_HEIGHT / 2);
    const keysDownRef = useRef(new Set<string>());
    const serveTimerRef = useRef(SERVE_PAUSE_MS);
    const gameOverRef = useRef(opts.gameOver ?? false);
    const botFnRef = useRef(opts.botFn ?? null);

    if (canvasRef.current && !captured) {
      captured = {
        canvas: canvasRef.current,
        stateRef,
        mouseYRef,
        keysDownRef,
        serveTimerRef,
        gameOverRef,
        botFnRef,
      };
    }

    usePongGameLoop({
      canvasRef,
      stateRef,
      mouseYRef,
      keysDownRef,
      serveTimerRef,
      gameOverRef,
      botFnRef,
      playerSide: opts.playerSide ?? 'first',
      drawFrame: drawFrameSpy,
      endGame: endGameSpy,
    });

    return (
      <canvas
        ref={(el) => {
          canvasRef.current = el;
          if (el && !captured) {
            captured = {
              canvas: el,
              stateRef,
              mouseYRef,
              keysDownRef,
              serveTimerRef,
              gameOverRef,
              botFnRef,
            };
          }
        }}
      />
    );
  }

  // Stub the 2d context BEFORE render — the loop reads it during the mount effect.
  const fakeCtx = {
    fillRect: vi.fn(),
    fillText: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    setLineDash: vi.fn(),
    scale: vi.fn(),
    set fillStyle(_v: unknown) {},
    set strokeStyle(_v: unknown) {},
    set font(_v: unknown) {},
    set textAlign(_v: unknown) {},
    set lineWidth(_v: unknown) {},
  } as unknown as CanvasRenderingContext2D;

  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function getContext(type: string) {
    if (type === '2d') return opts.noContext ? null : fakeCtx;
    return null;
  } as typeof HTMLCanvasElement.prototype.getContext;

  const { unmount } = render(<Host />);

  return {
    get handles() {
      if (!captured) throw new Error('Host did not mount');
      return captured;
    },
    unmount: () => {
      unmount();
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    },
  };
}

// rAF stub — accumulate callbacks so tests step through frames deterministically.
let rafCallbacks: Array<(t: number) => void> = [];
let rafIdCounter = 0;
/** Synthetic clock — drives both performance.now() AND the rAF timestamps so
 *  `dt = now - lastTime` is always coherent and non-negative. */
let perfNow = 0;

beforeEach(() => {
  rafCallbacks = [];
  rafIdCounter = 0;
  perfNow = 0;
  endGameSpy.mockReset();
  drawFrameSpy.mockReset();
  // Stub performance.now BEFORE the loop captures it as `lastTime`.
  // Using spyOn instead of stubGlobal so we only replace the `.now` method.
  vi.spyOn(performance, 'now').mockImplementation(() => perfNow);
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
    rafCallbacks.push(cb);
    return ++rafIdCounter;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true });
  tokensSpy.mockReturnValue({
    background: '#0a0a0a',
    foreground: '#fff',
    accent: '#7fff00',
    danger: '#ff4444',
    textDimmed: '#888',
    surfaceElevated: '#1a1a1a',
    backgroundElevated: '#151515',
    backgroundSurface: '#0f0f0f',
    backgroundSubtle: '#111',
    textSecondary: '#ccc',
    borderSubtle: '#222',
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Advance the synthetic clock by `dtMs` and fire the next pending rAF
 *  callback with the new timestamp. */
function step(dtMs: number) {
  perfNow += dtMs;
  const next = rafCallbacks.shift();
  if (next) next(perfNow);
}

describe('usePongGameLoop — init', () => {
  it('UGL.1 — no 2d context: logs structured error and never schedules a frame', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const h = setupGameLoop({ noContext: true });
    expect(rafCallbacks).toHaveLength(0);
    const log = errSpy.mock.calls
      .map((c) => {
        try {
          return JSON.parse(c[0] as string);
        } catch {
          return null;
        }
      })
      .find((p) => p?.action === 'pong:init');
    expect(log).toMatchObject({ action: 'pong:init', error: 'no_2d_context' });
    h.unmount();
  });

  it('UGL.2 — gameOverRef pre-set skips loop entirely (no rAF scheduled)', () => {
    const h = setupGameLoop({ gameOver: true });
    expect(rafCallbacks).toHaveLength(0);
    h.unmount();
  });

  it('UGL.3 — happy path: schedules an initial frame and sets canvas dims to logical * dpr', () => {
    const h = setupGameLoop({});
    expect(rafCallbacks.length).toBeGreaterThan(0);
    expect(h.handles.canvas.width).toBe(800);
    expect(h.handles.canvas.height).toBe(500);
    h.unmount();
  });
});

describe('usePongGameLoop — scoring path', () => {
  it('UGL.4 — score reaches POINTS_TO_WIN: endGame fired with the right side', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        score: { p1: POINTS_TO_WIN - 1, p2: 0 },
        // Ball at right edge with y=50; bot paddle parked at y=450 (far away)
        // so the swept paddle check returns null and checkScore fires 'p1'.
        ball: { x: 799, y: 50, vx: 200, vy: 0, speed: 200 },
        p2Y: 450,
      },
      playerSide: 'first',
      // Bot fn keeps the right paddle parked away from the ball so it can't deflect.
      botFn: () => 450,
    });
    // First rAF — establishes lastTime at perfNow=0 (dt=0 first iteration)
    step(0);
    // Second rAF after a 100ms tick — ball physics moves the ball past right wall,
    // checkScore returns 'p1', and p1 reaches POINTS_TO_WIN.
    step(100);
    expect(endGameSpy).toHaveBeenCalledWith('p1');
    h.unmount();
  });
});

describe('usePongGameLoop — timer expiry', () => {
  it('UGL.5 — timeRemainingMs <= 0 with unequal score: endGame fires with leader', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        score: { p1: 3, p2: 2 },
        timeRemainingMs: 50,
      },
    });
    step(0);
    step(100); // 100ms dt → timeRemainingMs becomes -50 (≤ 0)
    expect(endGameSpy).toHaveBeenCalledWith('p1');
    h.unmount();
  });
});

describe('usePongGameLoop — sudden death', () => {
  it('UGL.6 — tied at clock-out: enters sudden death, no endGame', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        score: { p1: 2, p2: 2 },
        timeRemainingMs: 50,
      },
    });
    step(0); // establishes lastTime (dt=0)
    step(60); // dt=50 (clamped) → timeRemainingMs = 0, still not ≤ 0
    step(60); // dt=50 (clamped) → timeRemainingMs = -50 ≤ 0, tied → sudden death
    // Should NOT end the game — enters resolution state instead.
    expect(endGameSpy).not.toHaveBeenCalled();
    expect(h.handles.stateRef.current.resolving).toBe(true);
    expect(h.handles.stateRef.current.suddenDeathMs).toBeGreaterThan(0);
    h.unmount();
  });

  it('UGL.7 — sudden death physics uses maxBallSpeed: Infinity + paddles', () => {
    // In sudden death the ball should accelerate without cap.
    // We verify by giving a high-speed ball and confirming it doesn't get clamped.
    const h = setupGameLoop({
      initialState: {
        serving: false,
        score: { p1: 3, p2: 3 },
        timeRemainingMs: 0,
        ball: { x: 400, y: 250, vx: 900, vy: 0, speed: 900 },
        p1Y: 250,
        p2Y: 250,
      },
    });
    step(0);
    step(16); // one tick at 16ms
    // Ball should NOT have been clamped — speed 900 > DEFAULT_MAX_BALL_SPEED(700)
    // but sudden death uses Infinity ceiling so it stays at 900 (or accelerates).
    expect(h.handles.stateRef.current.ball.speed).toBeGreaterThanOrEqual(900);
    h.unmount();
  });

  it('UGL.8 — overtime cap: no endGame call, loop stops', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        score: { p1: 2, p2: 2 },
        timeRemainingMs: 0,
      },
    });
    step(0);
    // Fast-forward through the full SUDDEN_DEATH_MAX_MS.
    const ticksToCap = Math.ceil(SUDDEN_DEATH_MAX_MS / 50) + 1;
    for (let i = 0; i < ticksToCap; i++) {
      step(50);
    }
    // Should NOT call endGame — the game enters resolution state.
    expect(endGameSpy).not.toHaveBeenCalled();
    // rAF loop has stopped (no pending callbacks after cap).
    expect(rafCallbacks).toHaveLength(0);
    h.unmount();
  });
});

describe('usePongGameLoop — crash recovery', () => {
  it('UGL.8 — drawFrame throws: logs structured crash + ends game with opponent', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    drawFrameSpy.mockImplementationOnce(() => {});
    drawFrameSpy.mockImplementationOnce(() => {
      throw new Error('drawFrame failure');
    });
    const h = setupGameLoop({
      initialState: { serving: false },
      playerSide: 'first', // botPaddle = 'p2Y' → opponent wins on crash
    });
    step(0);
    step(16);
    const log = errSpy.mock.calls
      .map((c) => {
        try {
          return JSON.parse(c[0] as string);
        } catch {
          return null;
        }
      })
      .find((p) => p?.action === 'pong:loop_crash');
    expect(log).toMatchObject({ action: 'pong:loop_crash' });
    expect(endGameSpy).toHaveBeenCalledWith('p2');
    h.unmount();
  });
});

describe('usePongGameLoop — paddle assignment per playerSide', () => {
  it('UGL.9 — playerSide=second uses p2Y as playerPaddle and p1Y as botPaddle', () => {
    const botFn = vi.fn((_y, _c, _dt) => 250);
    const h = setupGameLoop({
      initialState: { serving: false },
      playerSide: 'second',
      botFn,
    });
    step(0);
    step(16);
    // botFn called means bot was applied to the opposite paddle (p1Y here)
    expect(botFn).toHaveBeenCalled();
    h.unmount();
  });
});

describe('usePongGameLoop — serving state (rAF liveness)', () => {
  it('UGL.S1 — keeps scheduling frames while serving (loop must not die at serve)', () => {
    const h = setupGameLoop(); // createInitialState → serving=true
    step(0); // establish lastTime
    step(16); // serving branch — timer decrements, not expired
    expect(h.handles.stateRef.current.serving).toBe(true);
    expect(rafCallbacks.length).toBeGreaterThanOrEqual(1);
    h.unmount();
  });

  it('UGL.S2 — serve completes and normal play resumes', () => {
    const h = setupGameLoop();
    step(0);
    // Advance past SERVE_PAUSE_MS in frame-sized chunks.
    for (let t = 0; t < SERVE_PAUSE_MS + 64; t += 16) step(16);
    expect(h.handles.stateRef.current.serving).toBe(false);
    // Ball was reset and is moving (vx ±300 with rng 0.5).
    expect(Math.abs(h.handles.stateRef.current.ball.vx)).toBeGreaterThan(0);
    h.unmount();
  });
});

describe('usePongGameLoop — re-serve direction (worker parity)', () => {
  it('UGL.S3 — re-serves toward the scored-on player (p1 scores → ball travels right)', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        ball: { x: 796, y: 250, vx: 300, vy: 0, speed: 300 },
        score: { p1: 0, p2: 0 },
        timeRemainingMs: 60_000,
      },
    });
    step(0);
    step(16); // ball exits right → p1 scores → re-serve
    expect(h.handles.stateRef.current.score.p1).toBe(1);
    expect(h.handles.stateRef.current.serving).toBe(true);
    // Finish the serve pause.
    for (let t = 0; t < SERVE_PAUSE_MS + 64; t += 16) step(16);
    // Worker parity (step.ts): serve toward the scored-on player → vx > 0.
    expect(h.handles.stateRef.current.ball.vx).toBeGreaterThan(0);
    h.unmount();
  });
});

describe('usePongGameLoop — re-serve direction (worker parity, p2 side)', () => {
  it('UGL.S4 — re-serves toward the scored-on player (p2 scores → ball travels left)', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        ball: { x: 4, y: 400, vx: -300, vy: 0, speed: 300 },
        p1Y: 100, // p1 out of position — ball reaches the left goal
        score: { p1: 0, p2: 3 },
        timeRemainingMs: 60_000,
      },
    });
    step(0);
    step(16); // ball exits left → p2 scores → re-serve toward p1 (left)
    expect(h.handles.stateRef.current.score.p2).toBe(4);
    expect(h.handles.stateRef.current.serving).toBe(true);
    // Explicit non-overwrite proof: the ball is the score resetBall result
    // (centered), not the needsServe initial 'right' serve. Asserted right
    // after the score — after the serve pause the ball has already moved.
    expect(h.handles.stateRef.current.ball.x).toBeCloseTo(FIELD_WIDTH / 2);
    expect(h.handles.stateRef.current.ball.y).toBeCloseTo(FIELD_HEIGHT / 2);
    for (let t = 0; t < SERVE_PAUSE_MS + 64; t += 16) step(16);
    // Worker parity (step.ts): scorer p2 → towards 'left' → vx < 0.
    expect(h.handles.stateRef.current.ball.vx).toBeLessThan(0);
    h.unmount();
  });
});

describe('usePongGameLoop — sudden death display / resolution (R3-client-sd-coverage)', () => {
  it('UGL.SD1 — clock-out with tied score enters resolution state, loop stays alive', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        timeRemainingMs: 16, // expires on the first physics tick
        score: { p1: 2, p2: 2 },
        ball: { x: 400, y: 250, vx: 300, vy: 0, speed: 300 },
      },
    });
    step(0);
    step(16); // clock hits 0 with a tie → sudden death
    // ~2 seconds of sudden death with the ball bouncing between paddles.
    for (let t = 0; t < 2000; t += 16) step(16);
    expect(h.handles.stateRef.current.resolving).toBe(true);
    expect(h.handles.stateRef.current.timeRemainingMs).toBe(0);
    expect(endGameSpy).not.toHaveBeenCalled();
    // The rAF loop is still alive — sudden death plays until a goal or cap.
    expect(rafCallbacks.length).toBeGreaterThanOrEqual(1);
    h.unmount();
  });

  it('UGL.SD2 — golden goal during sudden death ends the game on the same tick', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        timeRemainingMs: 16,
        score: { p1: 2, p2: 2 },
        ball: { x: 400, y: 250, vx: 300, vy: 0, speed: 300 },
      },
    });
    step(0);
    step(16); // clock out → sudden death
    // Put the ball one tick from p1's golden goal.
    h.handles.stateRef.current.ball = { x: 796, y: 250, vx: 300, vy: 0, speed: 300 };
    step(16); // goal → sudden-victory end, same tick
    expect(h.handles.stateRef.current.score).toEqual({ p1: 3, p2: 2 });
    expect(endGameSpy).toHaveBeenCalledTimes(1);
    expect(endGameSpy).toHaveBeenCalledWith('p1');
    // The loop stopped — no frame scheduled after the win.
    expect(rafCallbacks.length).toBe(0);
    h.unmount();
  });

  it('UGL.SD3 — sudden-death cap freezes the loop without a local winner', () => {
    const h = setupGameLoop({
      initialState: {
        serving: false,
        timeRemainingMs: 0,
        suddenDeathMs: SUDDEN_DEATH_MAX_MS - 8,
        score: { p1: 1, p2: 1 },
        ball: { x: 400, y: 250, vx: 300, vy: 0, speed: 300 },
      },
    });
    step(0);
    step(16); // overtime exceeds the cap → frozen resolution state
    expect(h.handles.stateRef.current.resolving).toBe(true);
    // No local RNG invented a winner — the client never calls endGame here.
    expect(endGameSpy).not.toHaveBeenCalled();
    // Loop stopped in the resolution state.
    expect(rafCallbacks.length).toBe(0);
    h.unmount();
  });
});

describe('usePongGameLoop — shared-tick invariant guard (R3-client-invariant-stop)', () => {
  it('UGL.SD4 — a winner-null end never hangs the game: crash-recovery forfeit fires', async () => {
    const { advancePongTick } = await import('@cryptoduels/shared/games/pong/tick');
    vi.mocked(advancePongTick).mockImplementationOnce(() => ({
      scored: null,
      ended: { winner: null, reason: 'points' },
    }));
    const h = setupGameLoop({
      initialState: {
        serving: false,
        ball: { x: 796, y: 250, vx: 300, vy: 0, speed: 300 },
        timeRemainingMs: 60_000,
      },
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    step(0);
    step(16); // tick returns the impossible winner-null end
    // The invariant is logged, the loop stops, and the game does NOT hang:
    // the crash-recovery forfeit path produces a result.
    expect(errSpy.mock.calls.some((c) => String(c[0]).includes('pong:tick_invariant'))).toBe(true);
    errSpy.mockRestore();
    expect(endGameSpy).toHaveBeenCalledTimes(1);
    expect(endGameSpy).toHaveBeenCalledWith('p2'); // bot-side forfeit fallback
    expect(rafCallbacks.length).toBe(0);
    h.unmount();
  });
});
