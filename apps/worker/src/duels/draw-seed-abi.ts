/**
 * ABI for skill-draw draw-seed resolution.
 *
 * Functions + events deployed on CryptoDuelsVault for the VRF-based draw
 * resolution flow:
 *   - requestDuelSeed      — operator requests a VRF seed for a drawn skill duel
 *   - resolveSkillDraw     — operator resolves the draw using the on-chain seed
 *   - DuelSeedStored       — VRF callback, carries the random seed
 *   - DuelSeedRequested    — emitted when the operator requests the seed
 */

export const drawSeedAbi = [
  /**
   * Request a VRF seed for a skill duel that has reached a draw path.
   * Requires OPERATOR_ROLE and payment equal to the VRF fee.
   */
  {
    inputs: [{ name: 'duelId', type: 'uint256' }],
    name: 'requestDuelSeed',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
  /**
   * Resolve a drawn skill duel using the stored VRF seed.
   * Requires OPERATOR_ROLE. Reverts if the seed is not yet stored.
   */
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
  /**
   * Emitted when VRF fulfills and the seed is stored on-chain.
   * The duel stays ACTIVE — the operator must still call resolveSkillDraw.
   */
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'seed', type: 'uint256' },
    ],
    name: 'DuelSeedStored',
    type: 'event',
  },
  /**
   * Emitted when the operator requests the VRF seed.
   */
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
