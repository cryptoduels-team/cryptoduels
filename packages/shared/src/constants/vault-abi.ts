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
 * The permissionless cleanup call (ADR-0021/0037): anyone may expire an ACTIVE
 * duel past its block deadline, the caller earns the bounty. This is what the
 * player-facing "Recuperar fondos" button calls, so a stuck duel never depends
 * on the keeper being alive.
 */
export const VAULT_EXPIRE_DUEL_FRAGMENT = {
  inputs: [{ internalType: 'uint256', name: 'duelId', type: 'uint256' }],
  name: 'expireDuel',
  outputs: [],
  stateMutability: 'nonpayable',
  type: 'function',
} as const;

/**
 * Queue-entry surface (ADR-0036): the player-funded path that replaced duel
 * intents. A player locks one tier's stake with enterQueue and waits; the duel
 * is built later by createDuelFromQueue, which any player's client may send.
 *
 * Both the frontend (a player enters, leaves, renews and creates with their own
 * signature) and the worker (reads entries for pairing checks) need these, so
 * they live here instead of being copied into two hand-maintained ABIs.
 *
 * Mutability is part of the contract, not a detail: leaveQueue is NOT pausable
 * (a pause must never trap a player's stake), enterQueue and renewEntry ARE
 * (a pause stops new commitments), and createDuelFromQueue is payable because
 * for chance games msg.value is the randomness fee forwarded to the coordinator.
 * The mutability test pins all four; the deployed vault has exactly these.
 */
export const VAULT_QUEUE_READ_FRAGMENTS = [
  {
    inputs: [{ internalType: 'address', name: 'player', type: 'address' }],
    name: 'queueEntryOf',
    outputs: [
      {
        components: [
          { internalType: 'uint96', name: 'amount', type: 'uint96' },
          { internalType: 'uint64', name: 'expiresAt', type: 'uint64' },
          { internalType: 'uint8', name: 'tier', type: 'uint8' },
          { internalType: 'uint8', name: 'gameType', type: 'uint8' },
        ],
        internalType: 'struct CryptoDuelsVaultAdmin.QueueEntry',
        name: '',
        type: 'tuple',
      },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'address', name: 'player', type: 'address' },
      { internalType: 'uint8', name: 'tierId', type: 'uint8' },
      { internalType: 'uint8', name: 'gameType', type: 'uint8' },
    ],
    name: 'isReadyFor',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

export const VAULT_QUEUE_WRITE_FRAGMENTS = [
  {
    inputs: [
      { internalType: 'uint8', name: 'gameType', type: 'uint8' },
      { internalType: 'uint8', name: 'tierId', type: 'uint8' },
    ],
    name: 'enterQueue',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [],
    name: 'leaveQueue',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [],
    name: 'renewEntry',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'address', name: 'p1', type: 'address' },
      { internalType: 'address', name: 'p2', type: 'address' },
      { internalType: 'uint8', name: 'gameType', type: 'uint8' },
      { internalType: 'uint8', name: 'tierId', type: 'uint8' },
    ],
    name: 'createDuelFromQueue',
    outputs: [{ internalType: 'uint256', name: 'duelId', type: 'uint256' }],
    stateMutability: 'payable',
    type: 'function',
  },
] as const;

/**
 * Emitted when a player enters the queue. This is the ONLY way a client learns
 * its own entry's expiry without an extra view call, and the worker uses the
 * event stream to keep pairing state warm.
 */
export const VAULT_QUEUE_ENTERED_EVENT_FRAGMENT = {
  anonymous: false,
  inputs: [
    { indexed: true, internalType: 'address', name: 'player', type: 'address' },
    { indexed: true, internalType: 'uint8', name: 'gameType', type: 'uint8' },
    { indexed: true, internalType: 'uint8', name: 'tierId', type: 'uint8' },
    { indexed: false, internalType: 'uint96', name: 'amount', type: 'uint96' },
    { indexed: false, internalType: 'uint64', name: 'expiresAt', type: 'uint64' },
  ],
  name: 'QueueEntered',
  type: 'event',
} as const;

/**
 * Emitted when a player's queue entry is cleared — the explicit `leaveQueue`
 * and the permissionless `releaseExpiredEntry` both fire it. A leave from
 * another tab leaves this tab's `queueEntryOf` read stale, so the client
 * watches it alongside `QueueEntered` to refetch.
 */
export const VAULT_QUEUE_LEFT_EVENT_FRAGMENT = {
  anonymous: false,
  inputs: [
    { indexed: true, internalType: 'address', name: 'player', type: 'address' },
    { indexed: false, internalType: 'uint96', name: 'amount', type: 'uint96' },
  ],
  name: 'QueueLeft',
  type: 'event',
} as const;

/**
 * Emitted when a duel is created (via operator createDuel or the permissionless
 * createDuelFromQueue). The frontend uses it to know the duelId after the
 * creation tx confirms; the worker pairs it with match:found delivery.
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
