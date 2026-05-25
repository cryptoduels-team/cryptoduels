'use client';

// ADR-2: selector — IS_MOCK_MODE is constant at module load; hook order never drifts.
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { PongGameMock } from '@/games/pong/PongGameMock';
import { PongGameProduction } from '@/games/pong/PongGameProduction';
import type { GameResult } from '@/games/types';

export interface PongGameProps {
  duelId: string;
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
  /** 'first' = left paddle, 'second' = right paddle */
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

/** Route to the correct implementation based on build-time mock flag. */
export function PongGame(props: PongGameProps) {
  return IS_MOCK_MODE ? <PongGameMock {...props} /> : <PongGameProduction {...props} />;
}
