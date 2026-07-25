'use client';

import { type Dispatch, useEffect, useRef } from 'react';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import type { SkillDuelAction } from '@/duels/ui/skill-duel-reducer';
import { useWsContext } from '@/ws/WebSocketProvider';

/**
 * Listens for `chess:game_start` via WS and dispatches `GAME_STARTED` to the
 * skill-duel reducer. Only mounts at phase=waiting, gameId=CHESS_GAME_ID.
 *
 * Receives `dispatch` directly (stable per `useReducer` contract) instead of an
 * `onGameStart` callback prop. This eliminates the prop-identity churn that
 * would tear down the subscription on every parent render — the effect deps
 * become only `subscribe` (stable from context) and `expectedDuelId`.
 */
export function ChessGameStartListener({
  dispatch,
  expectedDuelId,
}: {
  dispatch: Dispatch<SkillDuelAction>;
  expectedDuelId: string | undefined;
}) {
  const { subscribe } = useWsContext();
  const calledRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribe((msg: ServerMessage) => {
      if (calledRef.current) return;
      if (msg.type !== 'chess:game_start') return;
      // @security Ignore messages for a different duel — protects against stale
      // or replayed WS frames. Expected duelId comes from parent prop chain
      // (matchmaking → SkillDuelPage → SkillDuelContent → here).
      if (expectedDuelId !== undefined && msg.payload.duelId !== expectedDuelId) return;
      calledRef.current = true;
      dispatch({
        type: 'GAME_STARTED',
        gameType: 'chess',
        duelId: msg.payload.duelId,
        color: msg.payload.color,
        opponentAddress: msg.payload.opponentAddress,
      });
    });
    return unsubscribe;
  }, [subscribe, dispatch, expectedDuelId]);

  return null;
}

/**
 * Listens for `pong:game_start` via WS and dispatches `GAME_STARTED` to the
 * skill-duel reducer. Buffered path (message arrived before mount) is handled
 * by the `useMountEffect` in `SkillDuelContent` (the parent), which mounts this
 * listener. Only mounts at phase=waiting, gameId=PONG_GAME_ID.
 *
 * Same stable-dispatch + duelId-guard contract as `ChessGameStartListener`.
 */
export function PongGameStartListener({
  dispatch,
  expectedDuelId,
}: {
  dispatch: Dispatch<SkillDuelAction>;
  expectedDuelId: string | undefined;
}) {
  const { subscribe } = useWsContext();
  const calledRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribe((msg: ServerMessage) => {
      if (calledRef.current) return;
      if (msg.type !== 'pong:game_start') return;
      // @security Ignore messages for a different duel — see ChessGameStartListener.
      // Without this guard, a spoofed or replayed pong:game_start with a
      // different duelId would transition the phase and let the inner hook
      // initialise the predictor with the wrong `side`, causing the result
      // modal to render the wrong winner/loser (on-chain settlement remains
      // authoritative, but the UI lie is itself a security defect).
      if (expectedDuelId !== undefined && msg.payload.duelId !== expectedDuelId) return;
      calledRef.current = true;
      dispatch({
        type: 'GAME_STARTED',
        gameType: 'pong',
        duelId: msg.payload.duelId,
        side: msg.payload.side,
        opponentAddress: msg.payload.opponentAddress,
      });
    });
    return unsubscribe;
  }, [subscribe, dispatch, expectedDuelId]);

  return null;
}
