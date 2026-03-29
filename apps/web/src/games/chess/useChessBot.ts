import { useEffect, useRef } from 'react';
import type { Chess } from 'chess.js';
import { getRandomMove, getBotDelay } from '@/games/chess/MockChessBot';
import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';

interface UseChessBotOptions {
  game: InstanceType<typeof Chess>;
  gameOver: boolean;
  isPlayerTurn: boolean;
  moveLogRef: React.RefObject<MoveLogEntry[]>;
  onMoveApplied: (from: string, to: string) => void;
  checkGameState: () => boolean;
}

/**
 * Handles bot (opponent) move generation in mock mode.
 *
 * @security MOCK ONLY — production uses WebSocket chess:move_made events.
 */
export function useChessBot({
  game,
  gameOver,
  isPlayerTurn,
  moveLogRef,
  onMoveApplied,
  checkGameState,
}: UseChessBotOptions) {
  const fenRef = useRef(game.fen());

  // Track FEN changes to trigger bot moves
  useEffect(() => {
    fenRef.current = game.fen();
  }, [game]);

  useEffect(() => {
    if (gameOver || isPlayerTurn) return;

    const delay = getBotDelay();
    const timer = setTimeout(() => {
      const uci = getRandomMove(game);
      if (!uci) return;

      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;

      const previousFen = game.fen();
      const legalMovesBeforeMove = game.moves().length;

      const move = game.move({ from, to, promotion });
      if (move) {
        moveLogRef.current.push({
          move: uci,
          fen: previousFen,
          timestamp: Date.now(),
          legalMoves: legalMovesBeforeMove,
          isPlayer: false,
        });
        onMoveApplied(move.from, move.to);
        checkGameState();
      }
    }, delay);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.fen(), gameOver, isPlayerTurn]);
}
