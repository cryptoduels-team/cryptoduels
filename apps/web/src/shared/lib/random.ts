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
  // biome-ignore lint/style/noNonNullAssertion: Uint8Array(1) always has index 0 populated
  return buf[0]!;
}

/** Return a cryptographically random integer in [0, max). Bias-free via rejection sampling. */
export function cryptoRandomInt(max: number): number {
  if (max <= 0 || max > 256) throw new RangeError('cryptoRandomInt: max must be 1-256');
  const limit = 256 - (256 % max);
  let val: number;
  do {
    val = cryptoRandomByte();
  } while (val >= limit);
  return val % max;
}

/** Return a cryptographically random float in [0, 1) with 32-bit granularity. */
export function cryptoRandomFloat(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  // biome-ignore lint/style/noNonNullAssertion: Uint32Array(1) always has index 0 populated
  return buf[0]! / 0x100000000;
}

/** Return a cryptographically random float in [-0.5, 0.5). */
export function cryptoRandomSignedFloat(): number {
  return cryptoRandomFloat() - 0.5;
}
