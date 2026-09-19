/**
 * Pure target-resolution logic for the tier-parity gate, split out from the I/O
 * script (`check-tier-parity.ts`) so it is unit-testable without an RPC round-trip.
 */
import { type Address } from 'viem';
export type Network = 'saigon' | 'mainnet';
/** Validate the NETWORK env value (default saigon). Throws on any other value so
 * a typo can never silently misroute the gate to the wrong chain. */
export declare function parseNetwork(raw: string | undefined): Network;
/**
 * Resolve the vault from the env override or the canonical table, failing loud
 * if neither is a real address. The previous `as Address` cast masked the
 * `mainnet.vault === undefined` (pre-deploy) case as a valid address — the exact
 * "TypeScript lie" addresses.ts was refactored to kill (typo mainnet/Saigon = fund loss).
 */
export declare function resolveVault(envVault: string | undefined, fallback: Address | undefined, network: Network): Address;
//# sourceMappingURL=check-tier-parity.lib.d.ts.map