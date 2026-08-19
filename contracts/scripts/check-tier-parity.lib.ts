/**
 * Pure target-resolution logic for the tier-parity gate, split out from the I/O
 * script (`check-tier-parity.ts`) so it is unit-testable without an RPC round-trip.
 */
import { type Address, isAddress } from 'viem';

export type Network = 'saigon' | 'mainnet';

/** Validate the NETWORK env value (default saigon). Throws on any other value so
 * a typo can never silently misroute the gate to the wrong chain. */
export function parseNetwork(raw: string | undefined): Network {
  if (raw === undefined || raw === 'saigon') return 'saigon';
  if (raw === 'mainnet') return 'mainnet';
  throw new Error(`Invalid NETWORK="${raw}" — expected 'saigon' or 'mainnet'`);
}

/**
 * Resolve the vault from the env override or the canonical table, failing loud
 * if neither is a real address. The previous `as Address` cast masked the
 * `mainnet.vault === undefined` (pre-deploy) case as a valid address — the exact
 * "TypeScript lie" addresses.ts was refactored to kill (typo mainnet/Saigon = fund loss).
 */
export function resolveVault(
  envVault: string | undefined,
  fallback: Address | undefined,
  network: Network,
): Address {
  const candidate = envVault ?? fallback;
  if (candidate === undefined || !isAddress(candidate)) {
    throw new Error(
      `No valid vault for NETWORK=${network}: set VAULT_ADDRESS or seed ADDRESSES.${network}.vault`,
    );
  }
  return candidate;
}
