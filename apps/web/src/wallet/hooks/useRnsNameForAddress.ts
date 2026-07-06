'use client';

import { useRnsName as useTantoRnsName } from '@sky-mavis/tanto-widget';
import { CHAIN_ID } from '@/contracts/addresses';

/**
 * Resolve a Ronin address to its .ron RNS name.
 * Wraps tanto-widget's `useRnsName` with the project's chain ID.
 *
 * @security RNS names are display-only — never trust them for auth or funds.
 */
export function useRnsNameForAddress({
  address,
}: {
  address?: `0x${string}`;
}) {
  return useTantoRnsName({
    address,
    chainId: CHAIN_ID,
  });
}
