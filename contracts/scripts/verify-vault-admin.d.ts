/**
 * Read-only verification: derives deployer address from DEPLOYER_PRIVATE_KEY
 * in .env, then queries the Vault on Saigon to check if that address holds
 * DEFAULT_ADMIN_ROLE (required for upgradeToAndCall).
 *
 * Signs nothing, sends nothing. Pure read.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/verify-vault-admin.ts
 */
import 'dotenv/config';
//# sourceMappingURL=verify-vault-admin.d.ts.map