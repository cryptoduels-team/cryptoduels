/**
 * V3 — forceClearInDuel admin function for stale inDuel state.
 *
 * Background: historic pre-existing state on Saigon (engram #1564) showed
 * duel #80 in CANCELLED status while inDuel[player1/player2] remained true.
 * No admin path exists to recover those players. V3 adds a guarded admin
 * function for this exact scenario.
 *
 * Tests use setStorageAt to fabricate the patho­logical state (mapping slot
 * keccak256(abi.encode(address, slot=10))). Reading the baseline storage
 * layout confirms `inDuel` lives at slot 10. The same pattern simulates the
 * historic on-chain inconsistency without needing buggy V0 binary.
 */
export {};
//# sourceMappingURL=vault-force-clear-indue.test.d.ts.map