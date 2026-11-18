/**
 * Shared fragments for the live E2E scripts.
 *
 * `tiers(uint8)` is not in packages/shared (no web or worker consumer needs it),
 * and each script hand-writing its own copy is exactly the drift that broke the
 * mutability test once before. One literal here, imported by both.
 */
export const VAULT_TIER_FRAGMENT = {
  inputs: [{ name: '', type: 'uint8' }],
  name: 'tiers',
  outputs: [
    {
      components: [
        { name: 'amount', type: 'uint256' },
        { name: 'feeBps', type: 'uint16' },
        { name: 'active', type: 'bool' },
      ],
      internalType: 'struct TierConfig',
      type: 'tuple',
    },
  ],
  stateMutability: 'view',
  type: 'function',
} as const;
