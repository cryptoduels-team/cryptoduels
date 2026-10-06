import { getAddress } from 'viem';

/** 0x-prefixed 20-byte (40 hex nibble) address. */
const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;

/**
 * Normalizes an Ethereum-style hex address to lowercase form.
 *
 * Used as the canonical key format across the matchmaking subsystem
 * (in-memory queue + Redis queue) so that addresses with different
 * EIP-55 checksum casings are treated as the same player.
 *
 * Security: when the input carries EIP-55 checksum information (a mix of
 * upper- and lower-case hex letters) it is validated with viem's `getAddress`
 * before being lowercased. An invalid checksum is rejected, so a typo or an
 * address-poisoning attempt cannot become a matchmaking/escrow key.
 * All-lowercase or all-uppercase inputs carry no checksum to verify and are
 * canonicalized directly.
 *
 * @param address - 0x-prefixed 20-byte hex address (any casing)
 * @returns The validated address in canonical lowercase form
 * @throws If the input is not a 20-byte hex address or its EIP-55 checksum is invalid
 */
export function normalizeAddress(address: `0x${string}`): `0x${string}` {
  if (!ADDRESS_PATTERN.test(address)) {
    throw new Error(`normalizeAddress: not a 20-byte hex address: ${address}`);
  }
  const body = address.slice(2);
  // EIP-55 carries information only when both letter cases are present.
  const hasMixedCase = /[a-f]/.test(body) && /[A-F]/.test(body);
  if (hasMixedCase) {
    // getAddress() returns the canonical EIP-55 form; comparing it with the
    // input validates the checksum (a mismatch means a typo or poisoning).
    const checksummed = getAddress(address);
    if (checksummed !== address) {
      throw new Error(`normalizeAddress: invalid EIP-55 checksum: ${address}`);
    }
    return checksummed.toLowerCase() as `0x${string}`;
  }
  // No checksum to verify: an all-lower or all-upper input canonicalizes directly.
  return address.toLowerCase() as `0x${string}`;
}
