/**
 * Transfer DEFAULT_ADMIN_ROLE from deployer to a Gnosis Safe multisig.
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/post-deploy/transfer-ownership.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY  — deployer EOA private key
 *   MULTISIG_ADDRESS      — Gnosis Safe address to receive DEFAULT_ADMIN_ROLE
 *   RONIN_RPC_URL         — Ronin mainnet RPC (or set via --network ronin)
 *
 * Dry-run (read-only):
 *   DRY_RUN=true npx hardhat run scripts/post-deploy/transfer-ownership.ts \
 *     --network ronin
 */
import 'dotenv/config';
//# sourceMappingURL=transfer-ownership.d.ts.map