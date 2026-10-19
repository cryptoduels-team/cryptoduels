/**
 * Minimal Vault ABI — only the events and functions the worker needs.
 * Extracted from CryptoDuelsVault artifact to avoid importing the full ABI.
 */
/**
 * `DuelResolved` as a standalone value.
 *
 * The reaper replays this event to reconcile a duel that resolved while nobody
 * was watching. It used to inline its own `parseAbiItem` copy of the same
 * signature, so a field added to the event could drift from the ABI the rest of
 * the worker uses.
 */
export const DUEL_RESOLVED_EVENT = {
  anonymous: false,
  inputs: [
    { indexed: true, name: 'duelId', type: 'uint256' },
    { indexed: true, name: 'winner', type: 'address' },
    { indexed: false, name: 'seed', type: 'uint256' },
    { indexed: false, name: 'gameType', type: 'uint8' },
    { indexed: false, name: 'prize', type: 'uint256' },
    { indexed: false, name: 'fee', type: 'uint256' },
  ],
  name: 'DuelResolved',
  type: 'event',
} as const;

export const vaultAbi = [
  // --- Functions ---
  {
    inputs: [
      { name: 'p1', type: 'address' },
      { name: 'p2', type: 'address' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tierId', type: 'uint8' },
    ],
    name: 'createDuel',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'cancelDuel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'expireDuel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [],
    name: 'duelCounter',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'duelExpirationBlocks',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'emergencyTimeoutBlocks',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'lastActiveDuelId',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'uint256' }],
    name: 'duels',
    outputs: [
      { name: 'player1', type: 'address' },
      { name: 'player2', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tier', type: 'uint8' },
      { name: 'status', type: 'uint8' },
      { name: 'createdBlock', type: 'uint256' },
      { name: 'vrfRequestHash', type: 'bytes32' },
      // Declared even though the worker does not read them today: an ABI that
      // stops short of the struct makes DUEL_FIELD indices 8 and 9 read
      // undefined instead of failing loudly.
      { name: 'drawSeed', type: 'uint256' },
      { name: 'drawSeedStored', type: 'bool' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'inDuel',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },

  // --- Emergency cancel ---
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'emergencyCancel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  // --- Commit-to-future-block fallback ---
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'announceFallback',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'executeFallback',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'uint256' }],
    name: 'fallbackRevealAt',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'seed', type: 'uint256' },
    ],
    name: 'DuelResolvedByFallback',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'revealAtBlock', type: 'uint256' },
    ],
    name: 'FallbackAnnounced',
    type: 'event',
  },

  // --- Skill game resolution ---
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'winner', type: 'uint8' },
      { name: 'replayHash', type: 'bytes32' },
    ],
    name: 'resolveSkillDuel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'requestDuelSeed',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'replayHash', type: 'bytes32' },
    ],
    name: 'resolveSkillDraw',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },

  // --- Events ---
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: true, name: 'player1', type: 'address' },
      { indexed: true, name: 'player2', type: 'address' },
      { indexed: false, name: 'gameType', type: 'uint8' },
      { indexed: false, name: 'tierId', type: 'uint8' },
      { indexed: false, name: 'entryAmount', type: 'uint256' },
    ],
    name: 'DuelCreated',
    type: 'event',
  },
  DUEL_RESOLVED_EVENT,
  {
    anonymous: false,
    inputs: [{ indexed: true, name: 'duelId', type: 'uint256' }],
    name: 'DuelCancelled',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [{ indexed: true, name: 'duelId', type: 'uint256' }],
    name: 'DuelExpired',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'player', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
    name: 'Deposited',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'player', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
    name: 'Withdrawn',
    type: 'event',
  },

  // --- Custom errors (CryptoDuelsVault.sol) ---
  { inputs: [], name: 'ZeroAmount', outputs: [], type: 'error' },
  {
    inputs: [
      { name: 'player', type: 'address' },
      { name: 'required', type: 'uint256' },
      { name: 'available', type: 'uint256' },
    ],
    name: 'InsufficientBalance',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [{ name: 'player', type: 'address' }],
    name: 'PlayerInDuel',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'currentStatus', type: 'uint8' },
    ],
    name: 'DuelNotActive',
    outputs: [],
    type: 'error',
  },
  { inputs: [{ name: 'tier', type: 'uint8' }], name: 'TierNotActive', outputs: [], type: 'error' },
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'currentBlock', type: 'uint256' },
      { name: 'requiredBlock', type: 'uint256' },
    ],
    name: 'CancelTooEarly',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'caller', type: 'address' },
    ],
    name: 'NotDuelParticipant',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'EmergencyCancelTooEarly',
    outputs: [],
    type: 'error',
  },
  { inputs: [{ name: 'player', type: 'address' }], name: 'SelfDuel', outputs: [], type: 'error' },
  {
    inputs: [{ name: 'winner', type: 'uint8' }],
    name: 'InvalidWinner',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'NotSkillGame',
    outputs: [],
    type: 'error',
  },
  { inputs: [], name: 'InvalidReplayHash', outputs: [], type: 'error' },

  // --- Fallback errors ---
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'currentBlock', type: 'uint256' },
      { name: 'minBlock', type: 'uint256' },
    ],
    name: 'FallbackTooEarly',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'FallbackNotForSkillGames',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'AlreadyAnnounced',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'FallbackNotAnnounced',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'revealAt', type: 'uint256' },
      { name: 'currentBlock', type: 'uint256' },
    ],
    name: 'FallbackRevealNotReady',
    outputs: [],
    type: 'error',
  },
  {
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'revealAt', type: 'uint256' },
    ],
    name: 'FallbackBlockhashExpired',
    outputs: [],
    type: 'error',
  },

  // --- Skill game events ---
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: true, name: 'winner', type: 'address' },
      { indexed: false, name: 'replayHash', type: 'bytes32' },
      { indexed: false, name: 'gameType', type: 'uint8' },
      { indexed: false, name: 'prize', type: 'uint256' },
      { indexed: false, name: 'fee', type: 'uint256' },
    ],
    name: 'SkillDuelResolved',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'winner', type: 'uint8' },
      { indexed: false, name: 'replayHash', type: 'bytes32' },
      { indexed: false, name: 'gameType', type: 'uint8' },
      { indexed: false, name: 'prize', type: 'uint256' },
      { indexed: false, name: 'fee', type: 'uint256' },
      { indexed: false, name: 'seed', type: 'uint256' },
    ],
    name: 'SkillDuelDrawDecided',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'seed', type: 'uint256' },
    ],
    name: 'DuelSeedStored',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'requestHash', type: 'bytes32' },
    ],
    name: 'DuelSeedRequested',
    type: 'event',
  },
] as const;
