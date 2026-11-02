/**
 * Bot network gate — pure function that decides whether the bot may be enabled
 * based on the requested env flag AND the active chainId.
 *
 * Policy (allowlist semantics):
 *   - The bot is testnet-QA-only tooling. It operates with a real on-chain
 *     wallet that holds real USDC on mainnet. Allowing it there would expose
 *     real funds and block real players.
 *   - Only Saigon testnet (chainId 202601) is explicitly allowed.
 *   - Ronin mainnet (2020) is always blocked, even when BOT_ENABLED=true.
 *   - Any other chainId (Ethereum mainnet 1, Anvil 31337, future chains) is
 *     also blocked — allowlist, not blocklist.
 *
 * @param envBotEnabled - The value parsed from BOT_ENABLED env var.
 * @param chainId       - The active chain (from CHAIN_ID env var).
 * @returns             - `true` only when the env flag is set AND the chain
 *                        is in the known-testnet allowlist.
 */
export const SAIGON_CHAIN_ID = 202601;
export const MAINNET_CHAIN_ID = 2020;

/** Chain IDs where the bot is permitted to operate (testnet allowlist). */
const BOT_ALLOWED_CHAIN_IDS: ReadonlySet<number> = new Set([SAIGON_CHAIN_ID]);

export function resolveBotEnabled(envBotEnabled: boolean, chainId: number): boolean {
  if (!envBotEnabled) return false;
  return BOT_ALLOWED_CHAIN_IDS.has(chainId);
}
