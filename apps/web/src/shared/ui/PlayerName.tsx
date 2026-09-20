'use client';

import { useRnsName } from '@sky-mavis/tanto-widget';
import { m } from 'motion/react';
import { truncateAddress } from '@/shared/lib/format';

interface PlayerNameProps {
  address: string;
  className?: string;
}

/**
 * Display a player's RNS name (.ron) with graceful fallback to truncated address.
 *
 * Uses @sky-mavis/tanto-widget's useRnsName hook which reads from the RNS Public Resolver.
 * On failure (network, expired name, no RNS), falls back to truncated address.
 *
 * @security
 * - RNS names are transferable NFTs — NEVER use as stable player identity
 * - Only for cosmetic display labels
 * - Store players by address, not by .ron name
 */
export function PlayerName({ address, className }: PlayerNameProps) {
  const { data: rnsName, isLoading } = useRnsName({
    address: address as `0x${string}`,
    chainId: 2020, // Ronin Mainnet
  });

  // Graceful fallback: show truncated address while loading or on failure
  const shortAddress = truncateAddress(address);
  const displayName = rnsName || shortAddress;
  // aria-label for assistive tech: readable name + address for disambiguation
  const ariaLabel = rnsName ? `${rnsName} (${shortAddress})` : shortAddress;

  return (
    <span className={className} title={address}>
      {/* sr-only label for screen readers: full RNS name + address for disambiguation */}
      <span className="sr-only">{ariaLabel}</span>
      {isLoading && !rnsName ? (
        // R1-H1: Use Framer Motion instead of CSS animate-pulse (GGA rule D4)
        <m.span
          className="inline-block"
          animate={{ opacity: [0.4, 0.8, 0.4] }}
          transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          {truncateAddress(address)}
        </m.span>
      ) : (
        displayName
      )}
    </span>
  );
}
