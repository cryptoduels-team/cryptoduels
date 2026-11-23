'use client';

// ADR-2 (revised): selector — IS_MOCK_MODE is constant at module load. The mock
// branch is lazy-imported so its module-scope `assertMockMode()` guard (per
// project BLOCKER convention) cannot throw in production builds. A static import of
// PongGameMock loaded the mock module on every page that transitively touched
// the games registry — including /wallet/deposit — and the assertMockMode throw
// cascaded through registry → wagmi/queryClient bootstrap, leaving the deposit
// flow in a broken state where the on-chain tx landed but the UI never
// advanced past "Aprobar 10.00 USDC". PongGameProduction stays statically
// imported because it is production-safe.
import { lazy, Suspense } from 'react';
import { PongGameProduction } from '@/games/pong/PongGameProduction';
import type { GameResult } from '@/games/types';
import { IS_MOCK_MODE } from '@/shared/lib/env';

const PongGameMock = lazy(() =>
  import('@/games/pong/PongGameMock').then((m) => ({ default: m.PongGameMock })),
);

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
  if (IS_MOCK_MODE) {
    return (
      <Suspense fallback={null}>
        <PongGameMock {...props} />
      </Suspense>
    );
  }
  return <PongGameProduction {...props} />;
}
