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
    inputs: [],
    name: 'vrfFeeFallback',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    // How many blocks after creation a duel can still be resolved. The frontend
    // needs it to bound the block range it scans for `DuelResolved`; the worker
    // already declared this fragment for its own reaper, so it belongs here rather
    // than in two copies.
    inputs: [],
    name: 'duelExpirationBlocks',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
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
    { internalType: 'uint16', name: 'feeBpsAtMatch', type: 'uint16' },
    { internalType: 'uint8', name: 'skillAtMatch', type: 'uint8' },
  ],
  stateMutability: 'view',
  type: 'function',
} as const;

/**
 * Duel-intent surface (ADR-0022): the player-funded creation path.
 *
 * Both the frontend (a player creates or joins with their own signature) and
 * the worker (reads open intents for matchmaking and expiry) need these, so
 * they live here instead of being copied into two hand-maintained ABIs — the
 * failure mode this module already fixed once for `balances`/`duels`.
 *
 * Amounts are `uint96`/`uint64` on chain because the struct packs them; the
 * ABI declares the packed widths, not `uint256`, or viem decodes the wrong
 * offsets.
 */
export const VAULT_INTENT_READ_FRAGMENTS = [
  {
    inputs: [{ internalType: 'uint256', name: 'intentId', type: 'uint256' }],
    name: 'readDuelIntent',
    outputs: [
      { internalType: 'address', name: 'player', type: 'address' },
      { internalType: 'uint256', name: 'amount', type: 'uint256' },
      { internalType: 'uint256', name: 'expiresAt', type: 'uint256' },
      { internalType: 'uint8', name: 'tier', type: 'uint8' },
      { internalType: 'uint8', name: 'gameType', type: 'uint8' },
      { internalType: 'bool', name: 'open', type: 'bool' },
      { internalType: 'uint8', name: 'skillAtCreation', type: 'uint8' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'address', name: 'player', type: 'address' }],
    name: 'getOpenIntentCount',
    outputs: [{ internalType: 'uint8', name: 'count', type: 'uint8' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'getNextIntentId',
    outputs: [{ internalType: 'uint256', name: 'id', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

/**
 * Intent write surface. `joinDuel` is `payable` — the joiner pays the VRF fee in
 * `msg.value`. `createDuelIntent` is **not** payable: the deployed vault has no
 * `payable` on it, so attaching value reverts the transaction before it is mined.
 * Both used to be declared payable here, and that single word made every chance
 * duel created from the UI revert while skill games (value 0n) worked — the kind
 * of drift a selector-based parity gate cannot see, because the selector is the
 * same either way.
 */
export const VAULT_INTENT_WRITE_FRAGMENTS = [
  {
    inputs: [
      { internalType: 'uint8', name: 'gameType', type: 'uint8' },
      { internalType: 'uint8', name: 'tierId', type: 'uint8' },
    ],
    name: 'createDuelIntent',
    outputs: [{ internalType: 'uint256', name: 'intentId', type: 'uint256' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: 'intentId', type: 'uint256' }],
    name: 'joinDuel',
    outputs: [{ internalType: 'uint256', name: 'duelId', type: 'uint256' }],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: 'intentId', type: 'uint256' }],
    name: 'cancelDuelIntent',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: 'intentId', type: 'uint256' }],
    name: 'expireDuelIntent',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

/**
 * Emitted when a player opens an intent. This is the ONLY way a client learns
 * the new `intentId`: a transaction does not return the values of its call, so
 * without this event the UI cannot address, poll or cancel the intent it just
 * created. `DuelIntentConsumed` covers the other half (a join).
 */
export const VAULT_INTENT_CREATED_EVENT_FRAGMENT = {
  anonymous: false,
  inputs: [
    { indexed: true, internalType: 'uint256', name: 'intentId', type: 'uint256' },
    { indexed: true, internalType: 'address', name: 'player', type: 'address' },
    { indexed: false, internalType: 'uint8', name: 'gameType', type: 'uint8' },
    { indexed: false, internalType: 'uint8', name: 'tier', type: 'uint8' },
    { indexed: false, internalType: 'uint256', name: 'amount', type: 'uint256' },
    { indexed: false, internalType: 'uint64', name: 'expiresAt', type: 'uint64' },
  ],
  name: 'DuelIntentCreated',
  type: 'event',
} as const;

/**
 * Emitted when a duel is created (via createDuel, createDuelIntent, or joinDuel).
 * The frontend uses it to know the duelId after a join tx confirms.
 */
export const VAULT_DUEL_CREATED_FRAGMENT = {
  anonymous: false,
  inputs: [
    { indexed: true, internalType: 'uint256', name: 'duelId', type: 'uint256' },
    { indexed: true, internalType: 'address', name: 'player1', type: 'address' },
    { indexed: true, internalType: 'address', name: 'player2', type: 'address' },
    { internalType: 'uint8', name: 'gameType', type: 'uint8' },
    { internalType: 'uint8', name: 'tier', type: 'uint8' },
    { internalType: 'uint256', name: 'amount', type: 'uint256' },
  ],
  name: 'DuelCreated',
  type: 'event',
} as const;

/** Emitted when a join consumes an intent; the frontend uses it to follow the duel. */
export const VAULT_INTENT_EVENT_FRAGMENT = {
  anonymous: false,
  inputs: [
    { indexed: true, internalType: 'uint256', name: 'intentId', type: 'uint256' },
    { indexed: true, internalType: 'uint256', name: 'duelId', type: 'uint256' },
    { indexed: true, internalType: 'address', name: 'joiner', type: 'address' },
  ],
  name: 'DuelIntentConsumed',
  type: 'event',
} as const;
