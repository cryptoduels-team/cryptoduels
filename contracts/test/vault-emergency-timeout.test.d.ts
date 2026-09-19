/**
 * Vault V4 — `emergencyTimeoutBlocks` configurable storage.
 *
 * Tests the new storage-based timeout for `emergencyCancel`, replacing the
 * compile-time constant `EMERGENCY_TIMEOUT = 6000`. Default seeded to 300
 * via `reinitializeV4`; admin can tune within `[50, 6000]` via setter.
 *
 * RED-first: these tests describe the V4 contract and MUST fail on V3.
 */
export {};
//# sourceMappingURL=vault-emergency-timeout.test.d.ts.map