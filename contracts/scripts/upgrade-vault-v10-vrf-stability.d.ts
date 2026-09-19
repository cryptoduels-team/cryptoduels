/**
 * UUPS upgrade v10 for CryptoDuelsVault on Saigon — VRF fulfillment stability.
 *
 * Aligns deployed vault with current repo source: 4-param VRF request API
 * with compliant gasPriceToFulfill (>= 21 gwei), CEI hygiene, hash cleanup.
 *
 * Script modeled on upgrade-vault-v9-vrf-hash-cleanup.ts:126-308 pattern:
 *   1. Pre-flight: verify coordinator 0xa60c1e07..., read IMPL_SLOT
 *   2. activeDuelCount==0 gate — REVERT if any active duels
 *   3. storage:check via contracts/scripts/storage-layout/cli.ts
 *   4. Deploy new impl with encodeDeployData([VRF_COORDINATOR])
 *   5. upgradeToAndCall(newImpl, '0x')
 *   6. Post-verify: implementation slot, coordinator, bytecode fingerprint
 *
 * Usage:
 *   cd contracts && npx tsx scripts/upgrade-vault-v10-vrf-stability.ts
 *
 * Requires DEPLOYER_PRIVATE_KEY in .env (admin of the proxy).
 */
import 'dotenv/config';
//# sourceMappingURL=upgrade-vault-v10-vrf-stability.d.ts.map