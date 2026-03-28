/**
 * Crypto-safe random utilities.
 *
 * @security NEVER use Math.random() — it is predictable and unsuitable
 * for any application involving real value (USDC duels).
 * All randomness in CryptoDuels MUST use crypto.getRandomValues.
 */

/** Return a single cryptographically random byte (0-255). */
export function cryptoRandomByte(): number {
  const buf = new Uint8Array(1);
  crypto.getRandomValues(buf);
  return buf[0]!;
}

/** Return a cryptographically random float in [0, 1). */
export function cryptoRandomFloat(): number {
  return cryptoRandomByte() / 256;
}

/** Return a cryptographically random float in [-0.5, 0.5). */
export function cryptoRandomSignedFloat(): number {
  return cryptoRandomFloat() - 0.5;
}
