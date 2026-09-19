/**
 * Emergency pause script — pauses the CryptoDuelsVault immediately.
 *
 * Use this script when a critical bug or exploit is detected. Pausing
 * prevents new deposits and duel creation. Withdrawals and cancels remain
 * active so users can retrieve funds.
 *
 * The Vault also has an upgrade timelock (scheduleUpgrade → executeUpgrade)
 * that can gate upgrades when active duels exist, but pause is faster.
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/emergency/pause-contracts.ts \
 *     --network ronin
 *
 * Requires .env:
 *   DEPLOYER_PRIVATE_KEY  — address must hold DEFAULT_ADMIN_ROLE
 *   RONIN_RPC_URL         — Ronin mainnet RPC
 */
import 'dotenv/config';
//# sourceMappingURL=pause-contracts.d.ts.map