'use client';

/**
 * Production hook for Pong: WS subscription + predictor + rAF draw loop.
 * Result UI consumes server `pong:game_over` only; on-chain settlement is
 * authoritative — local physics never decides funds.
 */

import {
  clampPaddleY,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  MAX_PADDLE_SPEED,
  type PongState,
  SERVE_PAUSE_MS,
} from '@cryptoduels/shared/games/pong/physics';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { MutableRefObject, RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';
import { applySnapshot } from '@/games/pong/applySnapshot';
import {
  type BallInterpolator,
  createBallInterpolator,
  interpolateBall,
  pushSample,
} from '@/games/pong/interpolation';
import {
  createPredictor,
  integrateLocalPaddle,
  onLocalInput,
  type PredictorState,
} from '@/games/pong/predictor';
import { usePongRafLoop } from '@/games/pong/usePongRafLoop';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { useWsContext, type WsMessageListener } from '@/ws/WebSocketProvider';

export interface UsePongProductionStateProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** Shared with usePongInput — keyboard key state, consumed by the rAF loop. */
  keysDownRef: MutableRefObject<Set<string>>;
  duelId: string;
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

/**
 * Throttle for keyboard→server paddle_input dispatch. Matches the 30 Hz
 * pointer throttle in usePongInput so one input source cannot flood the WS
 * connection (the server's paddle_input bucket is 40 @ 30/s refill).
 */
const KEYBOARD_DISPATCH_THROTTLE_MS = 33;
/** Intent re-assertion window (native review WARNING
 * R3-subthreshold-divergence-no-closure): a silently dropped send (WS
 * buffered/dying socket) leaves the server gliding to a stale target while
 * the client glides to its intent — divergence within
 * RECONCILE_SNAP_THRESHOLD that never closes on its own. If the last
 * unacked input is older than this window when a snapshot arrives, the
 * current intent is re-dispatched. Target-Y semantics make the re-send
 * idempotent (same glide target, server treats it as a fresh input).
 * 250 ms ≈ 7.5 snapshot intervals — well beyond healthy ack latency. */
const PADDLE_INPUT_REASSERT_MS = 250;

/**
 * Narrows `ballInterpolatorRef.current` for closures without a manual
 * `useCallback` accessor. The ref is initialised synchronously during render
 * and never replaced, so it is non-null for the hook's lifetime. A module-level
 * function keeps a stable identity for effect dependencies without defeating
 * React Compiler (vercel-composition-patterns: no manual useMemo/useCallback).
 */
function requireInterpolator(ref: MutableRefObject<BallInterpolator | null>): BallInterpolator {
  const interp = ref.current;
  if (interp === null) throw new Error('ball interpolator not initialised');
  return interp;
}

export interface UsePongProductionStateReturn {
  mouseYRef: RefObject<number>;
  onPaddleTarget: (targetY: number) => void;
  onResign: () => void;
}

export function usePongProductionState({
  canvasRef,
  keysDownRef,
  duelId,
  playerAddress,
  opponentAddress,
  playerSide,
  onGameOver,
}: UsePongProductionStateProps): UsePongProductionStateReturn {
  const wsCtx = useWsContext();

  const predictorRef = useRef<PredictorState | null>(null);
  const mySideRef = useRef<'left' | 'right'>(playerSide === 'first' ? 'left' : 'right');
  const mouseYRef = useRef<number>(FIELD_HEIGHT / 2);
  // Ref mirror so the WS listener (bound once per effect) always reaches the
  // LATEST dispatch closure — onPaddleTarget captures per-render wsCtx.state,
  // and a stale closure could read a pre-reconnect connection state.
  const onPaddleTargetRef = useRef<(targetY: number) => void>(() => {});
  const lastTickRef = useRef<number>(-1);
  const gameOverFiredRef = useRef<boolean>(false);

  // ── Netcode visual parity (production report: ball passes through paddle) ──
  // Ball entity interpolation (Gaffer on Games): render one 30 Hz snapshot
  // interval behind, lerping between the last two samples — raw positions
  // jump ~23 units per snapshot at max speed, wider than a paddle.
  // Lazy init: createBallInterpolator() only on first render (the object is
  // never replaced afterwards). Plain `useRef(createBallInterpolator())`
  // re-runs the factory on every render (react-doctor/rerender-lazy-ref-init).
  const ballInterpolatorRef = useRef<BallInterpolator | null>(null);
  if (ballInterpolatorRef.current === null) {
    ballInterpolatorRef.current = createBallInterpolator();
  }
  // TS cannot narrow ref.current across closures — requireInterpolator()
  // carries the invariant set above (non-null for the hook's lifetime).
  // Serving overlay: the worker sets serving=false once at game creation and
  // then only ever sets serving=true on a score — it never flips back to
  // false (immediate re-serve is accepted design), so the raw flag would
  // stick "Sirviendo..." for the rest of the match. The client owns the
  // overlay duration: 800 ms from the first snapshot showing the goal.
  const servingUntilRef = useRef<number>(-1);
  const prevServingRef = useRef<boolean>(false);
  const prevScoreRef = useRef<{ p1: number; p2: number } | null>(null);

  const stateRef = useRef<PongState>({
    ball: { x: FIELD_WIDTH / 2, y: FIELD_HEIGHT / 2, vx: 0, vy: 0, speed: 300 },
    p1Y: FIELD_HEIGHT / 2,
    p2Y: FIELD_HEIGHT / 2,
    score: { p1: 0, p2: 0 },
    serving: true,
    timeRemainingMs: 60_000,
  });

  const [hasGameStart, setHasGameStart] = useState(false);
  // Last frame that dispatched a keyboard-derived paddle_input (30 Hz cap).
  const lastKeyboardDispatchMsRef = useRef<number>(-Infinity);

  // Ref-mirror keeps `onGameOver` stable without re-subscribing the WS effect.
  const onGameOverRef = useRef(onGameOver);
  useEffect(() => {
    onGameOverRef.current = onGameOver;
  }, [onGameOver]);

  // Consume buffered pong:game_start that arrived before PongGameProduction mounted.
  // The outer SkillDuelContent useMountEffect transitions phase waiting → playing
  // (which causes this hook to mount) but intentionally does NOT clear
  // pendingPongGameStart — we clear it here after reading it so the predictor is
  // always initialised even on the buffered fast path.
  // The wsCtx.subscribe branch below still handles the live-arrival path (server
  // retry on missed ack, reconnect replay).
  useMountEffect(() => {
    const pending = wsCtx.pendingPongGameStart;
    if (!pending) return;
    mySideRef.current = pending.side;
    predictorRef.current = createPredictor(FIELD_HEIGHT / 2);
    setHasGameStart(true);
    wsCtx.dispatch({ type: 'CLEAR_PENDING_PONG_GAME_START' });
  });

  useEffect(() => {
    const listener: WsMessageListener = (msg: ServerMessage) => {
      if (msg.type === 'pong:game_start') {
        // @security Ignore game_start messages for a different duel — protects
        // the predictor + rAF loop against stale/replayed/spoofed frames that
        // would otherwise flip `mySideRef` and cause the result modal to render
        // the wrong winner. On-chain settlement remains authoritative, but a
        // UI lie about the outcome is itself a security defect.
        if (msg.payload.duelId !== duelId) return;
        // Idempotency guard: if the predictor was already initialised (buffered
        // path via useMountEffect, or a prior live frame), ignore retries from
        // the worker's ack queue. Re-initialising would discard unacked inputs
        // and snap the local paddle prediction.
        if (predictorRef.current) return;
        mySideRef.current = msg.payload.side;
        predictorRef.current = createPredictor(FIELD_HEIGHT / 2);
        setHasGameStart(true);
        return;
      }

      if (msg.type === 'pong:state_snapshot' || msg.type === 'pong:score_update') {
        // R2 review: a stale queued snapshot after game_over must not mutate
        // state or re-arm the serving overlay (cosmetic flash on a settled
        // duel). The match is settled on-chain at this point.
        if (gameOverFiredRef.current) return;
        const predictor = predictorRef.current;
        if (!predictor) return;
        const snap = msg.type === 'pong:state_snapshot' ? msg.payload : msg.payload.keyframe;
        const applied = applySnapshot({
          snap,
          predictor,
          mySide: mySideRef.current,
          prevBallSpeed: stateRef.current.ball.speed,
          lastTick: lastTickRef.current,
        });
        if (!applied) return;
        stateRef.current = applied.state;
        lastTickRef.current = applied.nextTick;

        // Intent re-assertion: recover from silently dropped inputs (see
        // PADDLE_INPUT_REASSERT_MS). Re-dispatch the CURRENT accumulated
        // intent (mouseYRef), not the last throttled dispatch — the throttle
        // may have coalesced up to 33 ms of glide after the last send.
        // Target-Y semantics make the re-send idempotent (same glide
        // target, server treats it as a fresh input).
        // Throttle interplay (native review R3-reassert-throttle-interplay,
        // safe by construction): this branch can only fire when NO input
        // was dispatched for 250 ms — an active keyboard (33 ms) or pointer
        // (33 ms coalescing) stream keeps every buffer entry fresh, so the
        // re-assert stream and the dispatch streams can never overlap. The
        // key-up → re-assert sequence is the intended recovery path.
        const lastUnacked = predictor.buffer.at(-1);
        if (
          lastUnacked &&
          performance.now() - lastUnacked.clientTimeMs > PADDLE_INPUT_REASSERT_MS
        ) {
          onPaddleTargetRef.current(mouseYRef.current);
        }

        // Ball sample for entity interpolation (arrival clock = performance.now,
        // the same origin rAF timestamps use).
        pushSample(requireInterpolator(ballInterpolatorRef), {
          x: snap.ball.x,
          y: snap.ball.y,
          vx: snap.ball.vx,
          vy: snap.ball.vy,
          tick: snap.tick,
          recvTimeMs: performance.now(),
        });

        // Serving overlay: arm on the serving false→true flip OR on a score
        // change while the stuck flag is true (every goal re-serves but the
        // worker never clears the flag, so flip detection alone would miss
        // points 2..N).
        const scoreChanged =
          prevScoreRef.current === null ||
          prevScoreRef.current.p1 !== snap.score.p1 ||
          prevScoreRef.current.p2 !== snap.score.p2;
        if (snap.serving && (!prevServingRef.current || scoreChanged)) {
          servingUntilRef.current = performance.now() + SERVE_PAUSE_MS;
        }
        prevServingRef.current = snap.serving;
        prevScoreRef.current = { ...snap.score };
        return;
      }

      if (msg.type === 'pong:game_over') {
        // @security Double-fire guard; on-chain settlement is authoritative.
        // The winnerId/loserId derived here are OPTIMISTIC (server-side outcome
        // reflected locally). On-chain resolveSkillDuel is the canonical source
        // of truth for fund movement — this path only controls the result modal.
        // @see mapPongResult (resolver.ts) — mirror contract for the mock path;
        // keep field semantics aligned when either side gains a field.
        if (gameOverFiredRef.current) return;
        gameOverFiredRef.current = true;
        const { winner, finalScore } = msg.payload;
        const side = mySideRef.current;
        const p1 = side === 'left' ? playerAddress : opponentAddress;
        const p2 = side === 'left' ? opponentAddress : playerAddress;
        const winnerId = winner === 'p1' ? p1 : p2;
        const loserId = winnerId === p1 ? p2 : p1;
        onGameOverRef.current({
          winnerId,
          loserId,
          isTie: false,
          winnerDisplay: String(winner === 'p1' ? finalScore.p1 : finalScore.p2),
          loserDisplay: String(winner === 'p1' ? finalScore.p2 : finalScore.p1),
        });
      }
    };

    return wsCtx.subscribe(listener);
  }, [duelId, playerAddress, opponentAddress, wsCtx.subscribe]);

  function onPaddleTarget(targetY: number) {
    // R4 fix: after pong:game_over no further input may be queued — the
    // paddle visibly froze at the final score (production report: the player
    // could still move after the 5th point). The worker no-ops these anyway
    // (game removed), but the client must not keep gliding either.
    if (gameOverFiredRef.current) return;
    // Stale game inputs must never be queued — the next input after reconnect supersedes them.
    if (wsCtx.state !== 'connected') return;
    const predictor = predictorRef.current;
    if (!predictor) return;
    const seq = onLocalInput(predictor, targetY, performance.now());
    wsCtx.send({
      type: 'pong:paddle_input',
      payload: { duelId, sequenceNumber: seq, paddleY: targetY },
    });
  }

  function onResign() {
    wsCtx.send({ type: 'pong:resign', payload: { duelId } });
  }

  // Keep the listener-reachable dispatch closure current on every render.
  useEffect(() => {
    onPaddleTargetRef.current = onPaddleTarget;
  });

  // Per-frame state advance: keyboard input → gliding target, predicted
  // paddle glide (same interpolatePaddle clamp the server runs — the visual
  // paddle can no longer outrun the physical one), interpolated ball render
  // position, serving overlay expiry.
  // R1 fix (CRITICAL): this MUST be the single rAF loop — a second call would
  // run two rAF loops drawing the same canvas (double draw per frame).
  usePongRafLoop({
    canvasRef,
    stateRef,
    enabled: hasGameStart,
    onFrame: (dtMs, nowMs) => {
      // R4 fix: after game_over the frame keeps drawing the frozen final
      // state — no input, no integration, no overlay updates.
      if (gameOverFiredRef.current) return;

      const state = stateRef.current;
      const predictor = predictorRef.current;

      // R4 fix (production report: arrow keys dead in production mode):
      // usePongInput fills keysDownRef but only the MOCK loop consumed it.
      // Translate held keys into a target gliding at the server clamp and
      // dispatch it through the same throttled path as pointer input.
      // Input ownership: keyboard ACCUMULATES from mouseYRef (the pointer's
      // last position) and pointer events overwrite mouseYRef — last input
      // source wins. `dtMs > 0` deliberately suppresses the zero-dt first
      // rAF frame (no movement, no dispatch) rather than being a dead guard.
      // Throttle note (native review R3-keyboard-throttle-first-dispatch,
      // resolved as designed): pointer and keyboard throttle independently
      // (trailing-coalesce timer vs this rAF check). Holding a key while
      // moving the mouse can briefly send up to ~60 msg/s; the server bucket
      // (40 @ 30/s refill) drops the excess, which is harmless under target-Y
      // semantics — each dropped input is superseded by the next dispatch
      // 33 ms later, so divergence stays bounded by one throttle window.
      const keys = keysDownRef.current;
      const direction =
        (keys.has('arrowdown') || keys.has('s') ? 1 : 0) -
        (keys.has('arrowup') || keys.has('w') ? 1 : 0);
      if (direction !== 0 && predictor && dtMs > 0) {
        mouseYRef.current = clampPaddleY(
          mouseYRef.current + direction * MAX_PADDLE_SPEED * (dtMs / 1000),
        );
        if (nowMs - lastKeyboardDispatchMsRef.current >= KEYBOARD_DISPATCH_THROTTLE_MS) {
          lastKeyboardDispatchMsRef.current = nowMs;
          onPaddleTarget(mouseYRef.current);
        }
      }

      if (predictor && dtMs > 0) {
        // mySideRef is authoritative here (game_start may arrive post-render).
        const paddleKey = mySideRef.current === 'left' ? 'p1Y' : 'p2Y';
        state[paddleKey] = integrateLocalPaddle(predictor, dtMs);
      }
      const ball = interpolateBall(requireInterpolator(ballInterpolatorRef), nowMs);
      if (ball) {
        state.ball.x = ball.x;
        state.ball.y = ball.y;
      }
      state.serving = nowMs < servingUntilRef.current;
    },
  });

  return { mouseYRef, onPaddleTarget, onResign };
}
