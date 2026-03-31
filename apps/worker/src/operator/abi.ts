/**
 * Minimal Vault ABI — only the events and functions the worker needs.
 * Extracted from CryptoDuelsVault artifact to avoid importing the full ABI.
 */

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
    inputs: [],
    name: 'duelCounter',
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
      { name: 'entryAmount', type: 'uint256' },
      { name: 'gameType', type: 'uint8' },
      { name: 'status', type: 'uint8' },
      { name: 'requestId', type: 'bytes32' },
      { name: 'seed', type: 'uint256' },
      { name: 'createdBlock', type: 'uint256' },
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
] as const;
