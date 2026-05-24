'use client';

/**
 * Production hook for Pong: WS subscription + predictor + rAF draw loop.
 *
 * @security Non-money path: `pong:game_over` triggers result UI only; on-chain
 * settlement is authoritative.
 */

import { useEffect, useRef, useState, type RefObject } from 'react';
import { FIELD_HEIGHT, type PongState } from '@cryptoduels/shared/src/games/pong/physics';
import { applySnapshot } from '@/games/pong/applySnapshot';
import { drawFrame } from '@/games/pong/drawFrame';
import { createPredictor, onLocalInput, type PredictorState } from '@/games/pong/predictor';
import { getCanvasTokens } from '@/games/shared/canvas-tokens';
import type { GameResult } from '@/games/types';
import { useWsContext, type WsMessageListener } from '@/ws/WebSocketProvider';

const CANVAS_W = 800;
const CANVAS_H = 500;

export interface UsePongProductionStateProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  duelId: string;
  playerAddress: string;
  opponentAddress: string;
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

export interface UsePongProductionStateReturn {
  mouseYRef: RefObject<number>;
  onPaddleTarget: (targetY: number) => void;
  onResign: () => void;
}

export function usePongProductionState({
  canvasRef,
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
  const lastTickRef = useRef<number>(-1);
  const gameOverFiredRef = useRef<boolean>(false);
  const rafIdRef = useRef<number>(0);
  const cancelledRef = useRef<boolean>(false);

  const stateRef = useRef<PongState>({
    ball: { x: CANVAS_W / 2, y: CANVAS_H / 2, vx: 0, vy: 0, speed: 300 },
    p1Y: FIELD_HEIGHT / 2,
    p2Y: FIELD_HEIGHT / 2,
    score: { p1: 0, p2: 0 },
    serving: true,
    timeRemainingMs: 60_000,
  });

  const [hasGameStart, setHasGameStart] = useState(false);

  // Ref-mirror keeps `onGameOver` stable without re-subscribing the WS effect.
  const onGameOverRef = useRef(onGameOver);
  useEffect(() => {
    onGameOverRef.current = onGameOver;
  }, [onGameOver]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: canvasRef + stateRef are stable refs; hasGameStart drives loop visibility.
  useEffect(() => {
    cancelledRef.current = false;
    const tokens = getCanvasTokens();

    function loop() {
      if (cancelledRef.current) return;
      const canvas = canvasRef.current;
      if (canvas && hasGameStart) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          if (canvas.width !== CANVAS_W * dpr) {
            canvas.width = CANVAS_W * dpr;
            canvas.height = CANVAS_H * dpr;
            ctx.scale(dpr, dpr);
          }
          drawFrame(ctx, CANVAS_W, CANVAS_H, stateRef.current, tokens);
        }
      }
      rafIdRef.current = requestAnimationFrame(loop);
    }

    rafIdRef.current = requestAnimationFrame(loop);
    return () => {
      cancelledRef.current = true;
      cancelAnimationFrame(rafIdRef.current);
    };
  }, [hasGameStart]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: onGameOver excluded — handled via onGameOverRef (ref-mirror).
  useEffect(() => {
    const listener: WsMessageListener = (msg) => {
      if (msg.type === 'pong:game_start') {
        mySideRef.current = msg.payload.side;
        predictorRef.current = createPredictor(FIELD_HEIGHT / 2);
        setHasGameStart(true);
        return;
      }

      if (msg.type === 'pong:state_snapshot' || msg.type === 'pong:score_update') {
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
        return;
      }

      if (msg.type === 'pong:game_over') {
        // @security Double-fire guard; on-chain settlement is authoritative.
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

  return { mouseYRef, onPaddleTarget, onResign };
}
