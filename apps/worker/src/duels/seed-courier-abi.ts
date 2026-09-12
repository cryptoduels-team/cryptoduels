/**
 * ABIs for the seed courier: the mainnet consumer that emits RandomSeedFulfilled,
 * its request() entrypoint, the coordinator fee estimator, and the vault's
 * fulfillExternalSeed.
 *
 * Kept apart from the courier logic so the contract surface can be diffed against
 * the deployed artifacts without reading the delivery/pooling code.
 */

/** Event emitted by our MinimalVRFConsumer on mainnet when VRF fulfills. */
export const CONSUMER_EVENT_ABI = [
  {
    type: 'event',
    name: 'RandomSeedFulfilled',
    inputs: [{ name: 'seed', type: 'uint256', indexed: false }],
  },
] as const;

/** request() on our consumer, used to refill the pool. */
export const CONSUMER_REQUEST_ABI = [
  {
    type: 'function',
    name: 'request',
    stateMutability: 'payable',
    inputs: [
      { name: 'callbackGasLimit', type: 'uint256' },
      { name: 'gasPrice', type: 'uint256' },
      { name: 'refundAddr', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'seed',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/** estimateRequestRandomFee on the mainnet VRF coordinator. */
export const COORDINATOR_ESTIMATE_ABI = [
  {
    type: 'function',
    name: 'estimateRequestRandomFee',
    stateMutability: 'view',
    inputs: [
      { name: 'callbackGasLimit', type: 'uint256' },
      { name: 'gasPrice', type: 'uint256' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/** fulfillExternalSeed on the Saigon vault. */
export const VAULT_FULFILL_ABI = [
  {
    type: 'function',
    name: 'fulfillExternalSeed',
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'seed', type: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;
