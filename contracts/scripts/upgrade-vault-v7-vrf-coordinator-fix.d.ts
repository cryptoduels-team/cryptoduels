/**
 * UUPS upgrade v7 for CryptoDuelsVault on Saigon — fixes the phantom VRF
 * coordinator address introduced in PR #137 (April 2026). The `vrfCoordinator`
 * is an `immutable` set in the VRFConsumer constructor, so the only way to
 * change it is to deploy a new implementation with the correct address baked
 * into bytecode, then `upgradeToAndCall` the proxy.
 *
 * Root cause: `contracts/deploy/002_deploy_vault.ts:12` had a phantom address
 * `0xa155c6e5...` that the Sky Mavis VRF oracle backend does not monitor.
 * Every chance-game duel since PR #137 silently failed because requests
 * landed in a coordinator with no off-chain oracle attached.
 *
 * Fix: revert to `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` per
 * https://docs.roninchain.com/developers/tools/vrf (verified 2026-05-17 via
 * on-chain `estimateRequestRandomFee` returning 0.15 RON).
 *
 * No storage changes, no reinitializer. `upgradeToAndCall` with empty calldata.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v7-vrf-coordinator-fix.ts
 *
 * Requires `DEPLOYER_PRIVATE_KEY` in `.env` (admin of the proxy).
 */
import 'dotenv/config';
//# sourceMappingURL=upgrade-vault-v7-vrf-coordinator-fix.d.ts.map