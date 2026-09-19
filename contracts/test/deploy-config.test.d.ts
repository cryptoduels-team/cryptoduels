/**
 * Deploy script regression tests — guards against silent edits to the VRF
 * coordinator address (root cause of PR #137 incident: someone changed
 * `0xa60c1e07...` to a phantom address, breaking every chance-game duel on
 * Saigon for ~42 days until it was caught in May 2026).
 *
 * The Hardhat test suite uses MockVRFCoordinator, so these tests are the
 * only line of defense against a config drift in `002_deploy_vault.ts`
 * before it reaches a real-chain deploy.
 */
export {};
//# sourceMappingURL=deploy-config.test.d.ts.map