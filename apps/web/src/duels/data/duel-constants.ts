/**
 * Duel constants shared between mock and real modes.
 *
 * Addresses and timing values — no mock logic, no assertMockMode guard.
 */

export const RESOLVE_DURATION_MS = 3000;

export const MOCK_OPPONENT_ADDRESS: `0x${string}` = '0xB2e14a8c91f3d4E6789aAbB0123456789aBcDeF0';

// Placeholder player address used when no wallet is connected.
export const MOCK_PLAYER_ADDRESS: `0x${string}` = '0x7a3F000000000000000000000000000000000012';
