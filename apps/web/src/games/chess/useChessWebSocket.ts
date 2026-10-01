'use client';

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { useEffect, useRef } from 'react';
import { mapChessResult } from '@/games/chess/resolver';
import type { GameResult } from '@/games/types';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { useWsContext } from '@/ws/WebSocketProvider';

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
  // Call hooks unconditionally at the top level (Rules of React)
  const { send, subscribe, state } = useWsContext();
  const gameOverRef = useRef(gameOver);
  // eslint-disable-next-line react-hooks/refs -- latest-prop ref mirror; read only in the post-commit WS subscribe callback, not render
  gameOverRef.current = gameOver;

  // Subscribe to incoming chess messages (no-op in mock mode)
  useEffect(() => {
    if (IS_MOCK_MODE) return;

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
          // Case-insensitive: the worker sends `winner` lowercased; playerAddress
          // is EIP-55 checksummed. A strict === inverted winner/loser.
          const loserAddr = winner
            ? winner.toLowerCase() === playerAddress.toLowerCase()
              ? opponentAddress
              : playerAddress
            : '';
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
          if (msg.payload.code === WsErrorCode.CHOICE_INVALID) {
            onIllegalMoveRejected();
          }
          // DUEL_NOT_FOUND (4040) is expected during timeout — the server
          // already ended the game, so any in-flight move will get this error.
          // Silently ignore it; chess:game_over handles the actual end-of-game flow.
          break;
        }
      }
    });

    return unsubscribe;
  }, [
    duelId,
    playerAddress,
    opponentAddress,
    subscribe,
    onMoveMade,
    onGameOver,
    onDrawOffered,
    onIllegalMoveRejected,
  ]);

  // In mock mode, return no-op stubs. Hooks are still called unconditionally above.
  if (IS_MOCK_MODE) {
    return {
      sendMove: (_move: string, _fen: string) => {},
      sendResign: () => {},
      sendDrawOffer: () => {},
      sendDrawAccept: () => {},
      isWsReady: false,
    };
  }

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

  return {
    sendMove,
    sendResign,
    sendDrawOffer,
    sendDrawAccept,
    isWsReady: state === 'connected',
  };
}
