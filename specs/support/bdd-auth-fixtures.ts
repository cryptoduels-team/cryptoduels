/**
 * Fixtures mock para BDD specs de auth-wallet.
 */

export interface MockPlayer {
  playerId: string;
  walletAddress: string;
}

/** Crea un jugador mock con playerId y wallet deterministas. */
export function createMockPlayer(playerId = 'player-42', walletAddress = '0xabc...def'): MockPlayer {
  return { playerId, walletAddress };
}

/** Crea un JWT mock con payload { playerId, walletAddress }. */
export function createMockJWT(playerId = 'player-42', walletAddress = '0xabc...def'): string {
  return `mock-jwt.${playerId}.${walletAddress}`;
}

/** Convierte USDC (6 decimales) a satoshis BigInt. */
export function usdcToSatoshis(usdc: number): bigint {
  return BigInt(Math.round(usdc * 1_000_000));
}

export const fakeNonce = (): string => `nonce-${Math.random().toString(36).slice(2, 10)}`;
export const usdcToSatoshi = usdcToSatoshis;
