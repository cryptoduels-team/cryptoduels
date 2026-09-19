/**
 * Bot wallet setup for Saigon testnet.
 *
 * Generates (or reuses) a testnet-only bot wallet, transfers USDC from
 * the deployer, approves the Vault, and deposits USDC so the bot can duel.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/setup-bot-wallet.ts
 *
 * Environment:
 *   DEPLOYER_PRIVATE_KEY — deployer wallet with USDC balance
 *   BOT_PRIVATE_KEY      — (optional) reuse an existing bot key
 */
import 'dotenv/config';
//# sourceMappingURL=setup-bot-wallet.d.ts.map