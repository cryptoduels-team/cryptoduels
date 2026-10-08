import { getAddress } from 'viem';

/** 0x-prefixed 20-byte (40 hex nibble) address. */
export const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;

/**
 * EIP-55 carries information only when BOTH letter cases are present, so only a
 * mixed-case spelling can carry a checksum to verify: an all-lowercase or
 * all-uppercase address is a valid spelling with no checksum to check.
 */
export function addressesCarryChecksum(address: string): boolean {
  const body = address.slice(2);
  return /[a-f]/.test(body) && /[A-Z]/.test(body);
}

/**
 * True when an address is a valid 20-byte hex address whose mixed-case spelling
 * (if any) matches its own EIP-55 checksum. This is the ONE address rule for the
 * whole monorepo: `normalizeAddress` throws on it and `AddressSchema` (the
 * branded type) refines on it, so the two cannot disagree.
 */
export function isCanonicalAddress(address: string): boolean {
  if (!ADDRESS_PATTERN.test(address)) return false;
  return !addressesCarryChecksum(address) || getAddress(address as `0x${string}`) === address;
}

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
  if (!isCanonicalAddress(address)) {
    throw new Error(`normalizeAddress: invalid EIP-55 checksum: ${address}`);
  }
  return address.toLowerCase() as `0x${string}`;
}
