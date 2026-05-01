/**
 * Normalizes an Ethereum-style hex address to lowercase form.
 *
 * Used as the canonical key format across the matchmaking subsystem
 * (in-memory queue + Redis queue) so that addresses with different
 * EIP-55 checksum casings are treated as the same player.
 *
 * @param address - 0x-prefixed hex address (any casing)
 * @returns The same address with all hex digits lowercased
 */
export function normalizeAddress(address: `0x${string}`): `0x${string}` {
  return address.toLowerCase() as `0x${string}`;
}
