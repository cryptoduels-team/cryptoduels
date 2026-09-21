'use client';

/**
 * Production hook for Pong: WS subscription + predictor + rAF draw loop.
 * Result UI consumes server `pong:game_over` only; on-chain settlement is
 * authoritative — local physics never decides funds.
 */

import {
  FIELD_HEIGHT,
  FIELD_WIDTH,
  type PongState,
} from '@cryptoduels/shared/src/games/pong/physics';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { applySnapshot } from '@/games/pong/applySnapshot';
import { createPredictor, onLocalInput, type PredictorState } from '@/games/pong/predictor';
import { usePongRafLoop } from '@/games/pong/usePongRafLoop';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { useWsContext, type WsMessageListener } from '@/ws/WebSocketProvider';

export interface UsePongProductionStateProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  duelId: string;
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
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

  const stateRef = useRef<PongState>({
    ball: { x: FIELD_WIDTH / 2, y: FIELD_HEIGHT / 2, vx: 0, vy: 0, speed: 300 },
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

  usePongRafLoop({ canvasRef, stateRef, enabled: hasGameStart });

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
        // The winnerId/loserId derived here are OPTIMISTIC (server-side outcome
        // reflected locally). On-chain resolveSkillDuel is the canonical source
        // of truth for fund movement — this path only controls the result modal.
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

  return { mouseYRef, onPaddleTarget, onResign };
}
