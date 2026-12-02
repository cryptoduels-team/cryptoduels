/**
 * ABI fragments used by F2-P0 integration tests.
 *
 * Kept in a dedicated file so the chain-helpers logic stays under the
 * 400-LoC ceiling (F3-G7) and so a future RED-5 (or skill-game
 * variant) can reuse the same fragments without re-declaring them.
 *
 * @security Event signatures MUST match the contract source EXACTLY —
 *   the order of fields determines the topic[0] hash, so a mismatched
 *   ABI silently makes `getContractEvents` return no matches and any
 *   on-chain assertion based on those events becomes vacuously true.
 *   Validated against `contracts/contracts/CryptoDuelsVault.sol`.
 */

export const erc20Abi = [
  {
    inputs: [{ name: 'account', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    name: 'approve',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

export const vaultBalancesAbi = [
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'totalEscrow',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'accumulatedFees',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

export const vaultDepositAbi = [
  {
    inputs: [{ name: 'amount', type: 'uint256' }],
    name: 'deposit',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

export const vaultWithdrawAbi = [
  {
    inputs: [{ name: 'amount', type: 'uint256' }],
    name: 'withdraw',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    // CryptoDuelsVault.sol — event Withdrawn(address indexed player, uint256 amount)
    anonymous: false,
    inputs: [
      { indexed: true, name: 'player', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
    name: 'Withdrawn',
    type: 'event',
  },
] as const;

export const vaultDuelAbi = [
  {
    // ADR-0036 queue path — stake escrow from internal balance, TTL 10 min.
    inputs: [
      { name: 'gameType', type: 'uint8' },
      { name: 'tierId', type: 'uint8' },
    ],
    name: 'enterQueue',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    // ADR-0036: the PLAYER creates the duel once both entries wait for the
    // same tier/game; msg.value is the randomness fee forwarded to the
    // coordinator (refund addressed to the caller at resolve time).
    inputs: [
      { name: 'p1', type: 'address' },
      { name: 'p2', type: 'address' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tierId', type: 'uint8' },
    ],
    name: 'createDuelFromQueue',
    outputs: [{ name: 'duelId', type: 'uint256' }],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    // ADR-0036 queue read used by the fixture to clear leftover entries from
    // a previous failed run (leaveQueue if live; expired entries are settled
    // inside enterQueue itself).
    inputs: [{ name: 'player', type: 'address' }],
    name: 'queueEntryOf',
    outputs: [
      { name: 'amount', type: 'uint96' },
      { name: 'expiresAt', type: 'uint64' },
      { name: 'tier', type: 'uint8' },
      { name: 'gameType', type: 'uint8' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    // Never pausable (ADR-0036): returns the stake to the internal balance.
    inputs: [],
    name: 'leaveQueue',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    // Floor fee used when the live estimate is unavailable — the e2e fixture
    // sends max(estimate, vrfFeeFallback) × safety margin, mirroring
    // scripts/e2e/duel-saigon.ts funding logic.
    inputs: [],
    name: 'vrfFeeFallback',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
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
    // Contract uses `player1`/`player2` (not `p1`/`p2`).
    // viem's parseEventLogs surfaces args by their declared name.
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: true, name: 'player1', type: 'address' },
      { indexed: true, name: 'player2', type: 'address' },
      { indexed: false, name: 'gameType', type: 'uint8' },
      { indexed: false, name: 'tier', type: 'uint8' },
      { indexed: false, name: 'amount', type: 'uint256' },
    ],
    name: 'DuelCreated',
    type: 'event',
  },
  {
    // CryptoDuelsVault.sol — order matters for topic[0] hash:
    //   event DuelResolved(uint256 indexed duelId, address indexed winner,
    //                      uint256 seed, uint8 gameType, uint256 prize, uint256 fee);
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
] as const;

export const mockVrfAbi = [
  {
    inputs: [
      { name: 'consumer', type: 'address' },
      { name: 'reqHash', type: 'bytes32' },
      { name: 'randomSeed', type: 'uint256' },
    ],
    name: 'fulfillRandomSeed',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

/**
 * ABI fragments for skill-game resolution events and the resolveSkillDuel function.
 *
 * Event field order MUST match the contract source exactly:
 *   event SkillDuelResolved(uint256 indexed duelId, address indexed winner,
 *                           bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee)
 *   event SkillDuelDraw(uint256 indexed duelId, bytes32 replayHash, uint8 gameType)
 *
 * Validated against contracts/contracts/CryptoDuelsVault.sol.
 */
export const vaultSkillAbi = [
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
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'replayHash', type: 'bytes32' },
    ],
    name: 'resolveSkillDuelDraw',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    // CryptoDuelsVault.sol:
    //   event SkillDuelResolved(uint256 indexed duelId, address indexed winner,
    //                           bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee)
    // NOTE: replayHash, NOT seed. Skill games have no VRF seed.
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
    // CryptoDuelsVault.sol:
    //   event SkillDuelDraw(uint256 indexed duelId, bytes32 replayHash, uint8 gameType)
    anonymous: false,
    inputs: [
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: false, name: 'replayHash', type: 'bytes32' },
      { indexed: false, name: 'gameType', type: 'uint8' },
    ],
    name: 'SkillDuelDraw',
    type: 'event',
  },
] as const;
