/**
 * Domain errors for CryptoDuels worker.
 *
 * Each error carries a stable `code` string that maps 1:1 to the WS protocol
 * ErrorCode type. The frontend uses `code` to display localized messages;
 * never rely on `message` for control flow.
 */

export type DuelErrorCode =
  | 'PLAYER_NOT_FOUND'
  | 'INSUFFICIENT_BALANCE'
  | 'ALREADY_IN_DUEL'
  | 'INVALID_TIER'
  | 'DUEL_NOT_ACTIVE'
  | 'MATCHMAKING_ERROR'
  | 'UNAUTHORIZED'
  | 'INTERNAL_ERROR';

export class DuelError extends Error {
  override readonly name: string = 'DuelError';
  constructor(
    message: string,
    public readonly code: DuelErrorCode,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export class PlayerNotFoundError extends DuelError {
  override readonly name = 'PlayerNotFoundError';
  constructor(address: string) {
    super(`Player not found: ${address}`, 'PLAYER_NOT_FOUND');
  }
}

export class InsufficientBalanceError extends DuelError {
  override readonly name: string = 'InsufficientBalanceError';
  constructor(address: string, required: bigint, available: bigint) {
    super(
      `Insufficient balance: ${address} has ${available} but needs ${required}`,
      'INSUFFICIENT_BALANCE',
    );
  }
}

export class AlreadyInDuelError extends DuelError {
  override readonly name: string = 'AlreadyInDuelError';
  constructor(address: string) {
    super(`Player already in duel: ${address}`, 'ALREADY_IN_DUEL');
  }
}

export class InvalidTierError extends DuelError {
  override readonly name: string = 'InvalidTierError';
  constructor(tierId: number) {
    super(`Invalid tier: ${tierId}`, 'INVALID_TIER');
  }
}

export class DuelNotActiveError extends DuelError {
  override readonly name: string = 'DuelNotActiveError';
  constructor(duelId: bigint) {
    super(`Duel not active: ${duelId}`, 'DUEL_NOT_ACTIVE');
  }
}
