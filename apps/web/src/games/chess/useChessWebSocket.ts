'use client';

import { useEffect, useRef } from 'react';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { useWsContext } from '@/ws/WebSocketProvider';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import type { GameResult } from '@/games/types';
import { mapChessResult } from '@/games/chess/resolver';

type ChessEndReason = 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate';

interface UseChessWebSocketOptions {
  duelId: string;
  playerAddress: string;
  opponentAddress: string;
  gameOver: boolean;
  /** Called when the server broadcasts chess:move_made (opponent or echo). */
  onMoveMade: (move: string, fen: string, whiteTimeMs: number, blackTimeMs: number) => void;
  /** Called when the server sends chess:game_over — authoritative end. */
  onGameOver: (result: GameResult, reason: ChessEndReason) => void;
  /** Called when opponent offers a draw via chess:draw_offered. */
  onDrawOffered: (by: `0x${string}`) => void;
  /** Called when a move is rejected as illegal — revert optimistic state. */
  onIllegalMoveRejected: () => void;
}

/**
 * Handles chess WS messages in production mode.
 *
 * In mock mode this hook is a no-op — returns stubs that do nothing.
 * In production mode it:
 *  - Subscribes to chess:move_made, chess:game_over, chess:draw_offered
 *  - Sends chess:move, chess:resign, chess:draw_offer, chess:draw_accept
 *
 * @security chess:game_over is the ONLY authority for game end in production.
 */
export function useChessWebSocket({
  duelId,
  playerAddress,
  opponentAddress,
  gameOver,
  onMoveMade,
  onGameOver,
  onDrawOffered,
  onIllegalMoveRejected,
}: UseChessWebSocketOptions) {
  // In mock mode, return no-op stubs. The hook conditionally calls useWsContext
  // only in production — React Compiler handles this safely because IS_MOCK_MODE
  // is a build-time constant (process.env check evaluated at compile time).
  if (IS_MOCK_MODE) {
    return {
      sendMove: (_move: string, _fen: string) => {},
      sendResign: () => {},
      sendDrawOffer: () => {},
      sendDrawAccept: () => {},
      isWsReady: false,
    };
  }

  /* eslint-disable react-hooks/rules-of-hooks -- IS_MOCK_MODE is a build-time constant */
  const { send, subscribe, state } = useWsContext();
  const gameOverRef = useRef(gameOver);
  gameOverRef.current = gameOver;

  // Subscribe to incoming chess messages
  useEffect(() => {
    const unsubscribe = subscribe((msg: ServerMessage) => {
      if (gameOverRef.current) return;

      switch (msg.type) {
        case 'chess:move_made': {
          if (msg.payload.duelId !== duelId) return;
          onMoveMade(
            msg.payload.move,
            msg.payload.fen,
            msg.payload.whiteTimeMs,
            msg.payload.blackTimeMs,
          );
          break;
        }

        case 'chess:game_over': {
          if (msg.payload.duelId !== duelId) return;
          const winner = msg.payload.winner;
          const reason = msg.payload.reason;
          const loserAddr = winner
            ? (winner === playerAddress ? opponentAddress : playerAddress)
            : opponentAddress;
          const result = mapChessResult(winner, loserAddr, reason);
          onGameOver(result, reason);
          break;
        }

        case 'chess:draw_offered': {
          if (msg.payload.duelId !== duelId) return;
          onDrawOffered(msg.payload.by);
          break;
        }

        case 'error': {
          if (msg.payload.code === 'ILLEGAL_MOVE') {
            onIllegalMoveRejected();
          }
          break;
        }
      }
    });

    return unsubscribe;
  }, [duelId, playerAddress, opponentAddress, subscribe, onMoveMade, onGameOver, onDrawOffered, onIllegalMoveRejected]);

  function sendMove(moveStr: string, fen: string): void {
    send({
      type: 'chess:move',
      payload: { duelId, move: moveStr, fen },
    });
  }

  function sendResign(): void {
    send({
      type: 'chess:resign',
      payload: { duelId },
    });
  }

  function sendDrawOffer(): void {
    send({
      type: 'chess:draw_offer',
      payload: { duelId },
    });
  }

  function sendDrawAccept(): void {
    send({
      type: 'chess:draw_accept',
      payload: { duelId },
    });
  }
  /* eslint-enable react-hooks/rules-of-hooks */

  return {
    sendMove,
    sendResign,
    sendDrawOffer,
    sendDrawAccept,
    isWsReady: state === 'connected',
  };
}
