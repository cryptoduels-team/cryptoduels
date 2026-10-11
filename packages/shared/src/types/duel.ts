export const DuelStatus = {
  PENDING: 0,
  ACTIVE: 1,
  RESOLVED: 2,
  CANCELLED: 3,
  EXPIRED: 4,
} as const;
export type DuelStatus = (typeof DuelStatus)[keyof typeof DuelStatus];

export const GameType = {
  COIN_FLIP: 0,
  DICE: 1,
  HIGHER_LOWER: 2,
  CHESS: 3,
  PONG: 4,
  ROCK_PAPER_SCISSORS: 5,
} as const;
export type GameType = (typeof GameType)[keyof typeof GameType];

/** Runtime set of every valid gameType value — single source for validation across worker/web/tests. */
export const KNOWN_GAME_TYPE_VALUES: ReadonlySet<number> = new Set<number>(Object.values(GameType));

/** Game categories for matchmaking queue separation */
export type GameCategory = 'instant' | 'skill';

/** All instant game types — unified into a single queue */
export const INSTANT_GAME_TYPES = Object.freeze([
  GameType.COIN_FLIP,
  GameType.DICE,
  GameType.HIGHER_LOWER,
  GameType.ROCK_PAPER_SCISSORS,
] as const);

/** All skill-based game types — each gets its own dedicated queue */
export const SKILL_GAME_TYPES = Object.freeze([GameType.CHESS, GameType.PONG] as const);

export interface Duel {
  readonly id: bigint;
  readonly gameType: GameType;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly entryAmount: bigint;
  readonly status: DuelStatus;
  readonly seed: bigint | null;
  readonly winner: `0x${string}` | null;
  readonly createdAt: number;
  readonly resolvedAt: number | null;
}

/** Side choice for Coin Flip */
export type CoinSide = 'CARA' | 'CRUZ';
