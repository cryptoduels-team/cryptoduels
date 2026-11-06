/**
 * Deterministic addresses for BDD scenarios.
 *
 * A Gherkin step names a player with a human label — `P4`, `0xjoin`, `0xzzz`.
 * Production code needs a real address: `normalizeAddress` enforces
 * `/^0x[0-9a-fA-F]{40}$/` and rejects anything else, which is the correct
 * behaviour for a value that becomes an escrow and matchmaking key.
 *
 * Padding the label with zeros does not work. `'0xjoin'.padEnd(42, '0')` is 42
 * characters long and still invalid, because `j`, `o`, `i` and `n` are not hex
 * digits. The label has to be *converted*, not stretched.
 *
 * So: keccak256 the label and keep the low 20 bytes. Deterministic (the same
 * label always yields the same address, so scenarios can refer back to it),
 * collision-resistant (two labels will not silently become one player), and
 * always a valid 20-byte hex address.
 */

import { keccak256, toBytes } from 'viem';

const VALID_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * Derive a valid, deterministic 20-byte address from any label.
 *
 * Three cases, in order, and the order matters:
 *
 * 1. A real address passes through unchanged.
 * 2. A label whose zero-padding is already valid hex (`0xaaa`, `0xccc`) keeps
 *    that padding. This is deliberate: the rest of the suite still pads, so
 *    hashing these would silently give the same player two different
 *    addresses depending on which step touched it.
 * 3. Only a label that cannot be padded into hex (`0xjoin`, `P4`, `0xzzz`)
 *    is hashed. `j`, `o`, `i`, `n`, `P` and `z` are not hex digits, which is
 *    why `normalizeAddress` rejected them.
 */
export function labelToAddress(label: string): `0x${string}` {
  if (VALID_ADDRESS.test(label)) return label as `0x${string}`;

  const padded = label.padEnd(42, '0');
  if (VALID_ADDRESS.test(padded)) return padded.toLowerCase() as `0x${string}`;

  return `0x${keccak256(toBytes(label)).slice(-40)}` as `0x${string}`;
}
