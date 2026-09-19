/**
 * Configure tiers and post-deploy settings for mainnet.
 *
 * This script is the mainnet post-deploy configuration step. It must only be
 * run AFTER the Sky Mavis allowlist is confirmed (deployer address must be
 * whitelisted on Ronin mainnet before first deploy). Contact Sky Mavis through
 * official channels (Discord / partner program) and provide:
 *   - Deployer EOA address
 *   - Contract description (CryptoDuelsVault, GameResolver)
 *   - Audit report
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/post-deploy/allowlist-mainnet.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY  — deployer EOA private key
 *   RONIN_RPC_URL         — Ronin mainnet RPC
 */
import 'dotenv/config';
//# sourceMappingURL=allowlist-mainnet.d.ts.map