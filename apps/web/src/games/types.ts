import type React from 'react';

export interface GameResult {
  winnerId: string;
  loserId: string;
  winnerDisplay: string; // e.g. "HEADS" / "6" / "78"
  loserDisplay: string; // e.g. "TAILS" / "3" / "42"
  /** True when the initial rolls tied and a tiebreaker decided the winner (Dice). */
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
       * @param choices - Optional player-to-choice map for games with pre-VRF selection (e.g. Coin Flip).
       *                  Keys are hex addresses (`0x${string}`), values are game-specific choice strings.
       *                  Games without choices (Dice, Higher/Lower) ignore this parameter.
       */
      interpretResult: (
        seed: bigint,
        players: [string, string],
        choices?: Readonly<Record<`0x${string}`, string>>,
      ) => GameResult;
    })
  | (GamePluginBase & {
      resolutionMode: 'skill';
      GameComponent: React.ComponentType<SkillGameProps>;
    });
