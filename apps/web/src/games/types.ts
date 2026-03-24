import type React from 'react';

export interface GameResult {
  winnerId: string;
  loserId: string;
  winnerDisplay: string; // e.g. "HEADS" / "6" / "78"
  loserDisplay: string;  // e.g. "TAILS" / "3" / "42"
}

export interface GameAnimationProps {
  result: GameResult;
  onComplete: () => void;
}

export interface GamePlugin {
  id: number;
  name: string;
  description: string;
  icon: string; // Phosphor icon name (Light variant)
  Animation: React.ComponentType<GameAnimationProps>;
  interpretResult: (seed: bigint, players: [string, string]) => GameResult;
}
