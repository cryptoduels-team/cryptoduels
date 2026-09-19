/**
 * Post-upgrade vault configuration verification script.
 *
 * Read-only asserts that all critical config fields are preserved:
 * owner, operator role, USDC, VRF coordinator, gameResolver, tiers, fees,
 * isSkillGameType map. Output: clear PASS/FAIL per field.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/verify-vault-config.ts
 *
 * Requires DEPLOYER_PRIVATE_KEY in .env.
 */
import 'dotenv/config';
//# sourceMappingURL=verify-vault-config.d.ts.map