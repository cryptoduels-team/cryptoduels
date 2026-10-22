/** Intent events (player-signed duel creation, ADR-0022/ADR-0026). */
export const VAULT_INTENT_EVENT_FRAGMENTS = [
  // The matchmaker needs these to answer "is there an open intent I can join?",
  // which the contract cannot answer because it has no enumeration.
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'intentId', type: 'uint256' },
      { indexed: true, name: 'player', type: 'address' },
      { indexed: false, name: 'gameType', type: 'uint8' },
      { indexed: false, name: 'tier', type: 'uint8' },
      { indexed: false, name: 'amount', type: 'uint256' },
      { indexed: false, name: 'expiresAt', type: 'uint64' },
    ],
    name: 'DuelIntentCreated',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, name: 'intentId', type: 'uint256' },
      { indexed: true, name: 'duelId', type: 'uint256' },
      { indexed: true, name: 'joiner', type: 'address' },
    ],
    name: 'DuelIntentConsumed',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [{ indexed: true, name: 'intentId', type: 'uint256' }],
    name: 'DuelIntentCancelled',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [{ indexed: true, name: 'intentId', type: 'uint256' }],
    name: 'DuelIntentExpired',
    type: 'event',
  },
] as const;
