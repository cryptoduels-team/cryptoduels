/**
 * Fixtures mock para BDD specs de auth-wallet.
 * @test-only — nunca usar estos patrones en código de producción.
 */

export interface MockPlayer {
  playerId: string;
  walletAddress: string;
}

/** Crea un jugador mock con playerId y wallet deterministas. */
export function createMockPlayer(playerId = 'player-42', walletAddress = '0xabc...def'): MockPlayer {
  return { playerId, walletAddress };
}

/** Crea un JWT mock con payload { playerId, walletAddress }. @test-only — NO usar en producción. */
export function createMockJWT(playerId = 'player-42', walletAddress = '0xabc...def'): string {
  return `mock-jwt.${playerId}.${walletAddress}`;
}

/**
 * Convierte USDC (6 decimales) a satoshis BigInt.
 * Acepta string | number porque Cucumber 13 convierte capturas regex (\d+) a number
 * en runtime. Regla GGA: USDC siempre BigInt, nunca float.
 */
export function usdcToSatoshis(usdc: string | number): bigint {
  const raw = String(usdc);
  const [whole = '0', frac = ''] = raw.replace(/_/g, '').split('.');
  const fracPadded = (frac + '000000').slice(0, 6);
  return BigInt(whole) * 1_000_000n + BigInt(fracPadded);
}

/** Genera nonces deterministas para tests (secuencia incremental, no criptográfica). */
let nonceCounter = 0;
export const fakeNonce = (): string => `nonce-${(++nonceCounter).toString(36)}`;
