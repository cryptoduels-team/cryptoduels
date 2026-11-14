/**
 * Minimal VRFCoordinator ABI — the events and functions the oracle service needs.
 *
 * Extracted from the on-chain VRFCoordinator (T1, ADR-0034) to avoid importing
 * the full contract artifact. Follows the house style of abi/vault.ts:
 * exported const, `as const`.
 *
 * @module operator/abi/vrf-coordinator
 */

// ── Event: RandomSeedRequested ─────────────────────────────────────────

export const RANDOM_SEED_REQUESTED_EVENT = {
  anonymous: false,
  inputs: [
    { indexed: true, name: 'reqHash', type: 'bytes32' },
    { indexed: true, name: 'consumer', type: 'address' },
    { indexed: false, name: 'nonce', type: 'uint256' },
    { indexed: false, name: 'callbackGasLimit', type: 'uint256' },
    { indexed: false, name: 'gasPrice', type: 'uint256' },
    { indexed: false, name: 'fee', type: 'uint256' },
  ],
  name: 'RandomSeedRequested',
  type: 'event',
} as const;

// ── Function: fulfillRandomSeed ────────────────────────────────────────

export const FULFILL_RANDOM_SEED_ABI = {
  inputs: [
    {
      name: 'proof',
      type: 'tuple',
      components: [
        { name: 'pk', type: 'uint256[2]' },
        { name: 'gamma', type: 'uint256[2]' },
        { name: 'c', type: 'uint256' },
        { name: 's', type: 'uint256' },
        { name: 'seed', type: 'uint256' },
        { name: 'uWitness', type: 'address' },
        { name: 'cGammaWitness', type: 'uint256[2]' },
        { name: 'sHashWitness', type: 'uint256[2]' },
        { name: 'zInv', type: 'uint256' },
      ],
    },
    { name: 'reqHash', type: 'bytes32' },
  ],
  name: 'fulfillRandomSeed',
  outputs: [],
  stateMutability: 'nonpayable',
  type: 'function',
} as const;

// ── Function: getRequest ───────────────────────────────────────────────

export const GET_REQUEST_ABI = {
  inputs: [{ name: 'reqHash', type: 'bytes32' }],
  name: 'getRequest',
  outputs: [
    {
      name: '',
      type: 'tuple',
      components: [
        { name: 'consumer', type: 'address' },
        { name: 'refundAddress', type: 'address' },
        { name: 'nonce', type: 'uint256' },
        { name: 'callbackGasLimit', type: 'uint256' },
        { name: 'gasPrice', type: 'uint256' },
        { name: 'paidFee', type: 'uint256' },
        { name: 'fulfilled', type: 'bool' },
        { name: 'seed', type: 'uint256' },
      ],
    },
  ],
  stateMutability: 'view',
  type: 'function',
} as const;

// ── Combined ABI (used for watchContractEvent) ─────────────────────────

export const vrfCoordinatorAbi = [
  RANDOM_SEED_REQUESTED_EVENT,
  FULFILL_RANDOM_SEED_ABI,
  GET_REQUEST_ABI,
] as const;
