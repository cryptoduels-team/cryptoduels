/**
 * Vault ABI fragments shared by every consumer in the monorepo.
 *
 * The frontend keeps a deliberately small ABI (bundle size) and the operator
 * scripts keep their own, which is fine — but the fragments both of them need
 * were copied byte for byte, so a contract change had two places to forget.
 * Only the fragments that are genuinely duplicated live here; anything a single
 * consumer needs stays with that consumer.
 *
 * @security This ABI must match the deployed contract. After an upgrade, compare
 * against the compiled artifact before trusting a read.
 */
export const VAULT_READ_FRAGMENTS = [
  {
    inputs: [{ internalType: 'address', name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'address', name: '', type: 'address' }],
    name: 'inDuel',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint8', name: '', type: 'uint8' }],
    name: 'tiers',
    outputs: [
      { internalType: 'uint256', name: 'amount', type: 'uint256' },
      { internalType: 'uint16', name: 'feeBps', type: 'uint16' },
      { internalType: 'bool', name: 'active', type: 'bool' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

/**
 * The `duels(duelId)` view, with every field of the on-chain struct.
 *
 * Three consumers had their own copy at different lengths — the worker's ABI
 * stopped at eight fields while `DUEL_FIELD` indexed ten, so indices 8 and 9
 * read `undefined`. One definition, one length.
 */
export const VAULT_DUELS_FRAGMENT = {
  inputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
  name: 'duels',
  outputs: [
    { internalType: 'address', name: 'player1', type: 'address' },
    { internalType: 'address', name: 'player2', type: 'address' },
    { internalType: 'uint256', name: 'amount', type: 'uint256' },
    { internalType: 'uint8', name: 'gameType', type: 'uint8' },
    { internalType: 'uint8', name: 'tier', type: 'uint8' },
    { internalType: 'uint8', name: 'status', type: 'uint8' },
    { internalType: 'uint256', name: 'createdBlock', type: 'uint256' },
    { internalType: 'bytes32', name: 'vrfRequestHash', type: 'bytes32' },
    { internalType: 'uint256', name: 'drawSeed', type: 'uint256' },
    { internalType: 'bool', name: 'drawSeedStored', type: 'bool' },
  ],
  stateMutability: 'view',
  type: 'function',
} as const;
