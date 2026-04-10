import type { MoveLogEntry } from '@cryptoduels/shared/src/types/anticheat';
import type { Chess } from 'chess.js';
import { useEffect, useRef } from 'react';
import { IS_MOCK_MODE } from '@/shared/lib/env';

/** Lazily-loaded mock bot functions — only imported when IS_MOCK_MODE is true. */
type MockBotFns = {
  getRandomMove: (game: InstanceType<typeof Chess>) => string | null;
  getBotDelay: () => number;
};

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
 * MockChessBot is loaded via dynamic import to avoid triggering
 * assertMockMode() at module scope in production builds.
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
  const botFnsRef = useRef<MockBotFns | null>(null);

  // Lazily load mock bot functions in mock mode only
  useEffect(() => {
    if (!IS_MOCK_MODE || botFnsRef.current) return;
    import('@/games/chess/MockChessBot').then((mod) => {
      botFnsRef.current = { getRandomMove: mod.getRandomMove, getBotDelay: mod.getBotDelay };
    });
  }, []);

  // Track FEN changes to trigger bot moves
  useEffect(() => {
    fenRef.current = game.fen();
  }, [game]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: game is a mutable chess.js instance — adding game/game.fen/game.move/game.moves would cause infinite re-renders. checkGameState, onMoveApplied are render-scoped callbacks; moveLogRef is a stable ref. The effect re-runs on fen/gameOver/isPlayerTurn which is correct.
  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    if (gameOver || isPlayerTurn) return;

    const fns = botFnsRef.current;
    if (!fns) return;

    const delay = fns.getBotDelay();
    const timer = setTimeout(() => {
      const uci = fns.getRandomMove(game);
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
  }, [game.fen(), gameOver, isPlayerTurn]);
}
