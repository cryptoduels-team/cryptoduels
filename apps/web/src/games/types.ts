import type React from 'react';

export interface GameResult {
  winnerId: string;
  loserId: string;
  winnerDisplay: string; // e.g. "CARA" / "6" / "78"
  loserDisplay: string; // e.g. "CRUZ" / "3" / "42"
  /**
   * Always `false` for VRF instant games (CoinFlip, Dice, HigherLower)
   * because the contract guarantees distinct values per player.
   * Set to `true` only for skill games (Chess) on draws.
   */
  isTie: boolean;
}

export interface GameAnimationProps {
  result: GameResult;
  /** Address of the current player — used to map winner/loser to "you"/"opponent" */
  playerAddress: string;
  onComplete: () => void;
}

interface SkillGameProps {
  duelId: string;
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
  /**
   * Player assignment: 'first' or 'second'. Each game interprets this:
   * - Chess: first = white (moves first), second = black
   * - Pong: first = left paddle, second = right paddle
   */
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

/**
 * Runtime plugin: combines display metadata with animation + result logic.
 * `id` corresponds to `GameMeta.id` in `@cryptoduels/shared/src/constants/games`.
 * Display fields (name, description) should mirror the shared GameMeta values.
 */
interface GamePluginBase {
  id: number;
  name: string;
  description: string;
  icon: string; // Phosphor icon name (Light variant)
}

export type GamePlugin =
  | (GamePluginBase & {
      resolutionMode: 'vrf';
      Animation: React.ComponentType<GameAnimationProps>;

      /**
       * Derives the game outcome from the on-chain VRF seed and the two player addresses.
       *
       * Design decision: this signature takes `players` explicitly (not `winner: 1|2`) because:
       *  1. The frontend already has both addresses from the `DuelCreated` event.
       *  2. Returning explicit addresses eliminates the ambiguity of "who is player 1" at
       *     the call site — the resolver owns that mapping, callers receive unambiguous IDs.
       *  3. It mirrors the on-chain resolver contract parity requirement: the contract emits
       *     `player1` / `player2` from `DuelCreated`, and the resolver must process those
       *     same values to guarantee identical output.
       *
       * @security In production the `seed` MUST come from the `DuelResolved` on-chain event,
       * NOT from the WebSocket notification. The WebSocket is for low-latency UX only; the
       * frontend must verify against chain state to prevent result manipulation.
       *
       * @param seed    - The uint256 VRF seed emitted by `DuelResolved`.
       * @param players - Tuple of [player1Address, player2Address] from `DuelCreated`.
       */
      interpretResult: (seed: bigint, players: [string, string]) => GameResult;
    })
  | (GamePluginBase & {
      resolutionMode: 'skill';
      GameComponent: React.ComponentType<SkillGameProps>;
    });
