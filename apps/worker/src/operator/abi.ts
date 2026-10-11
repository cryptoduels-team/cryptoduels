/**
 * Minimal Vault ABI — only the events and functions the worker needs.
 * Extracted from CryptoDuelsVault artifact to avoid importing the full ABI.
 */

/**
 * Named indices for the `duels()` return tuple.
 *
 * The on-chain Duel struct (CryptoDuelsVault.sol) has 8 fields in this order:
 *   player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash
 *
 * Using named constants prevents silent breakage when the struct changes.
 */
export const DUEL_FIELD = {
  PLAYER1: 0,
  PLAYER2: 1,
  AMOUNT: 2,
  GAME_TYPE: 3,
  TIER: 4,
  STATUS: 5,
  CREATED_BLOCK: 6,
  VRF_REQUEST_HASH: 7,
  DRAW_SEED: 8,
  DRAW_SEED_STORED: 9,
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
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'resolveFallback',
    outputs: [],
    stateMutability: 'nonpayable',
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
      { indexed: true, name: 'reqHash', type: 'bytes32' },
      { indexed: true, name: 'consumer', type: 'address' },
    ],
    name: 'RandomnessFailed',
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
  {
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
  },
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
