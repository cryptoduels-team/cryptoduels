/**
 * Vault contract ABI — only the functions and events used by the frontend.
 * Extracted from CryptoDuelsVault.sol compiled artifact.
 *
 * The fragments the operator scripts also need come from
 * `@cryptoduels/shared/constants/vault-abi` instead of being copied twice.
 *
 * @security This ABI must match the deployed contract. Verify after any upgrade.
 */
import { VAULT_READ_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';

export const vaultAbi = [
  // --- Read functions ---
  {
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
      // Declared even though the UI does not read them yet: a truncated ABI is
      // how a later feature silently reads the wrong field.
      { internalType: 'uint256', name: 'drawSeed', type: 'uint256' },
      { internalType: 'bool', name: 'drawSeedStored', type: 'bool' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  ...VAULT_READ_FRAGMENTS,
  // --- Write functions ---
  {
    inputs: [{ internalType: 'uint256', name: 'amount', type: 'uint256' }],
    name: 'deposit',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: 'amount', type: 'uint256' }],
    name: 'withdraw',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  // --- Events ---
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'address', name: 'player', type: 'address' },
      { indexed: false, internalType: 'uint256', name: 'amount', type: 'uint256' },
    ],
    name: 'Deposited',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'address', name: 'player', type: 'address' },
      { indexed: false, internalType: 'uint256', name: 'amount', type: 'uint256' },
    ],
    name: 'Withdrawn',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'uint256', name: 'duelId', type: 'uint256' },
      { indexed: true, internalType: 'address', name: 'winner', type: 'address' },
      { indexed: false, internalType: 'uint256', name: 'seed', type: 'uint256' },
      { indexed: false, internalType: 'uint8', name: 'gameType', type: 'uint8' },
      { indexed: false, internalType: 'uint256', name: 'prize', type: 'uint256' },
      { indexed: false, internalType: 'uint256', name: 'fee', type: 'uint256' },
    ],
    name: 'DuelResolved',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'uint256', name: 'duelId', type: 'uint256' },
      { indexed: true, internalType: 'address', name: 'player1', type: 'address' },
      { indexed: true, internalType: 'address', name: 'player2', type: 'address' },
      { indexed: false, internalType: 'uint8', name: 'gameType', type: 'uint8' },
      { indexed: false, internalType: 'uint8', name: 'tier', type: 'uint8' },
      { indexed: false, internalType: 'uint256', name: 'amount', type: 'uint256' },
    ],
    name: 'DuelCreated',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [{ indexed: true, internalType: 'uint256', name: 'duelId', type: 'uint256' }],
    name: 'DuelCancelled',
    type: 'event',
  },
] as const;
